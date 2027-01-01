import assert from "node:assert/strict";
import { test } from "node:test";
import { assemblyFor, declareModule, formatFailure, input } from "@get-modular/assembly";
import {
  ConfirmedDocumentCapability,
  documentIdentity,
  StoreCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";
import {
  confirmedViewEntry,
  documentEntry,
  documentGroup,
  createDocumentCompositionForTest,
  createDocumentLifetime,
} from "@starter/document-gm/testing";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { createDocumentComposition, DocumentCompositionStartError } from "@starter/document-gm";

const makeInput = (name: string) =>
  input<DocumentCapabilities>()(
    declareModule({
      moduleId: `test/${name}`,
      implementationId: `test/${name}/selected`,
      owner: { authority: "test", path: [name] },
      provides: [StoreCapability.provide()],
      slots: [],
    }),
  );

void test("the composed document uses the host store and preserves revision checks", async () => {
  const store = createMemoryDocumentStore();
  const composition = await createDocumentComposition(store);
  try {
    assert.deepEqual(await composition.document.read(), { status: "empty" });
    assert.deepEqual(await composition.document.rename({ title: "First", expectedRevision: 0 }), {
      status: "saved",
      document: { title: "First", revision: 1 },
    });
    assert.deepEqual(await composition.document.rename({ title: "Stale", expectedRevision: 0 }), {
      status: "conflict",
      actualRevision: 1,
    });
  } finally {
    await composition.close();
  }
  await composition.close();
  assert.deepEqual(await store.load(), {
    status: "found",
    document: { title: "First", revision: 1 },
  });
});

void test("a missing store is refused before constructing the feature", async () => {
  const result = await assemblyFor<DocumentCapabilities>().prepare({
    profileId: "test/missing-store",
    modules: [documentGroup],
    roots: { document: documentEntry },
    inputs: {},
  });
  if (result.status !== "failed") {
    throw new Error("Expected an unresolved binding");
  }
  assert.equal(result.error.code, "assembly.prepare.unresolved-binding");
});

void test("a view without its required confirmed-state provider is refused", async () => {
  const result = await assemblyFor<DocumentCapabilities>().prepare({
    profileId: "test/missing-confirmed",
    modules: [confirmedViewEntry],
    roots: { view: confirmedViewEntry },
    inputs: {},
  });
  assert.equal(result.status, "failed");
  assert.equal(result.error.code, "assembly.prepare.unresolved-binding");
  assert.match(
    formatFailure(result, { includeAuthoringContext: true }),
    new RegExp(ConfirmedDocumentCapability.id, "u"),
  );
});

void test("multiple store candidates are refused before opening storage", async () => {
  const result = await assemblyFor<DocumentCapabilities>().prepare({
    profileId: "test/ambiguous-store",
    modules: [documentGroup],
    roots: { document: documentEntry },
    inputs: { first: makeInput("first"), second: makeInput("second") },
  });
  if (result.status !== "failed") {
    throw new Error("Expected an ambiguous binding");
  }
  assert.equal(result.error.code, "assembly.prepare.unresolved-binding");
  assert.deepEqual(result.error.cause, [
    {
      consumerImplementationId: `${documentIdentity.namespace}/document/portable`,
      slotId: "store",
      capabilityId: StoreCapability.id,
      cardinality: "required",
      groupPath: ["document"],
      candidates: ["test/first/selected", "test/second/selected"],
    },
  ]);
  const diagnostic = formatFailure(result, { includeAuthoringContext: true });
  assert.match(diagnostic, /choose a provider/u);
  assert.ok(diagnostic.includes(`${documentIdentity.namespace}/document/portable`));
  assert.match(diagnostic, /test\/first\/selected/u);
  assert.match(diagnostic, /test\/second\/selected/u);
});

void test("closing one composition leaves the borrowed store available for the next", async () => {
  const store = createMemoryDocumentStore();
  const first = await createDocumentComposition(store);
  assert.equal(
    (await first.document.rename({ title: "Retained", expectedRevision: 0 })).status,
    "saved",
  );
  await first.close();
  const second = await createDocumentComposition(store);
  try {
    assert.deepEqual(await second.document.read(), {
      status: "found",
      document: { title: "Retained", revision: 1 },
    });
  } finally {
    await second.close();
  }
});

void test("an unavailable read can be retried without replacing the composition", async () => {
  const store = createMemoryDocumentStore();
  let available = false;
  const composition = await createDocumentComposition({
    ...store,
    load: () => (available ? store.load() : Promise.resolve({ status: "unavailable" })),
  });
  try {
    assert.deepEqual(await composition.document.read(), { status: "unavailable" });
    available = true;
    assert.deepEqual(await composition.document.read(), { status: "empty" });
  } finally {
    await composition.close();
  }
});

void test("the static facade detaches and freezes a provider snapshot", async () => {
  const source = { title: "Original", revision: 1 };
  const composition = await createDocumentComposition({
    load: async () => ({ status: "found", document: source }),
    renameIfRevision: async () => ({ status: "unavailable" }),
  });
  try {
    const result = await composition.document.read();
    if (result.status !== "found") {
      throw new Error("Expected a document");
    }
    assert.ok(Object.isFrozen(result));
    assert.ok(Object.isFrozen(result.document));
    assert.notEqual(result.document, source);
    source.title = "Changed";
    assert.equal(result.document.title, "Original");
  } finally {
    await composition.close();
  }
});

void test("closing revokes new calls, drains an admitted call and preserves the borrowed store", async () => {
  const store = createMemoryDocumentStore();
  const held = Promise.withResolvers<void>();
  const entered = Promise.withResolvers<void>();
  const composition = await createDocumentComposition({
    ...store,
    renameIfRevision: async (command) => {
      entered.resolve();
      await held.promise;
      return store.renameIfRevision(command);
    },
  });
  const pending = composition.document.rename({ title: "Held", expectedRevision: 0 });
  await entered.promise;
  const closing = composition.close();
  assert.equal(composition.close(), closing);
  await assert.rejects(composition.document.read(), { code: "document.session.closed" });
  await assert.rejects(composition.document.rename({ title: "Refused", expectedRevision: 0 }), {
    code: "document.session.closed",
  });
  let finished = false;
  void closing.then(() => {
    finished = true;
    return null;
  });
  await Promise.resolve();
  assert.equal(finished, false);
  held.resolve();
  assert.equal((await pending).status, "saved");
  await closing;
  assert.deepEqual(await store.load(), {
    status: "found",
    document: { title: "Held", revision: 1 },
  });
  await assert.rejects(composition.document.read(), { code: "document.session.closed" });
});

void test("views follow confirmed state and closing one view never revokes another", async () => {
  const { delivered } = await import("@get-modular/observation/testing");
  const composition = await createDocumentComposition(createMemoryDocumentStore());
  const first = composition.views.open();
  const second = composition.views.open();
  let firstChanges = 0;
  let secondChanges = 0;
  first.subscribe(() => {
    firstChanges++;
  });
  second.subscribe(() => {
    secondChanges++;
  });
  try {
    assert.equal(first.getSnapshot(), first.getSnapshot());
    await composition.document.read();
    await delivered();
    assert.equal(firstChanges, 1);
    assert.equal(secondChanges, 1);
    await first.close();
    await composition.document.rename({ title: "Updated", expectedRevision: 0 });
    await delivered();
    assert.equal(firstChanges, 1);
    assert.equal(secondChanges, 2);
    const reopened = composition.views.open();
    assert.deepEqual(reopened.getSnapshot(), {
      status: "found",
      document: { title: "Updated", revision: 1 },
    });
    assert.equal(reopened.getSnapshot(), reopened.getSnapshot());
    await reopened.close();
  } finally {
    await first.close();
    await second.close();
    await composition.close();
  }
});

void test("stale reads and saves never roll back confirmed revisions; contradictions fail", async () => {
  const delayedRead =
    Promise.withResolvers<import("@starter/document-contracts").ReadDocumentResult>();
  const delayedSave =
    Promise.withResolvers<import("@starter/document-contracts").StoreRenameResult>();
  let reads = 0;
  const composition = await createDocumentComposition({
    load: async () => {
      reads++;
      return reads === 1
        ? delayedRead.promise
        : {
            status: "found",
            document: { title: reads === 2 ? "New" : "Contradiction", revision: 2 },
          };
    },
    renameIfRevision: async () => delayedSave.promise,
  });
  const view = composition.views.open();
  try {
    const oldRead = composition.document.read();
    const oldSave = composition.document.rename({ title: "Old", expectedRevision: 0 });
    await composition.document.read();
    delayedRead.resolve({ status: "empty" });
    delayedSave.resolve({ status: "saved", document: { title: "Old", revision: 1 } });
    await Promise.all([oldRead, oldSave]);
    assert.deepEqual(view.getSnapshot(), {
      status: "found",
      document: { title: "New", revision: 2 },
    });
    await assert.rejects(composition.document.read(), { code: "document.confirmed.inconsistent" });
    assert.deepEqual(view.getSnapshot(), {
      status: "found",
      document: { title: "New", revision: 2 },
    });
  } finally {
    await view.close();
    await composition.close();
  }
});

void test("close aborts view delivery before draining an admitted write", async () => {
  const { delivered } = await import("@get-modular/observation/testing");
  const held = Promise.withResolvers<void>();
  const entered = Promise.withResolvers<void>();
  const store = createMemoryDocumentStore();
  const composition = await createDocumentComposition({
    ...store,
    renameIfRevision: async (command) => {
      entered.resolve();
      await held.promise;
      return store.renameIfRevision(command);
    },
  });
  const view = composition.views.open();
  let calls = 0;
  view.subscribe(() => {
    calls++;
  });
  await composition.document.read();
  const write = composition.document.rename({ title: "In flight", expectedRevision: 0 });
  await entered.promise;
  const close = composition.close();
  await delivered();
  assert.equal(calls, 0);
  held.resolve();
  assert.equal((await write).status, "saved");
  await close;
  assert.equal(calls, 0);
  assert.deepEqual(await store.load(), {
    status: "found",
    document: { title: "In flight", revision: 1 },
  });
});

void test("independent compositions retain distinct confirmed identities", async () => {
  const a = await createDocumentComposition(createMemoryDocumentStore());
  const b = await createDocumentComposition(createMemoryDocumentStore());
  const av = a.views.open();
  const bv = b.views.open();
  try {
    await Promise.all([a.document.read(), b.document.read()]);
    await a.document.rename({ title: "A", expectedRevision: 0 });
    assert.deepEqual(av.getSnapshot(), { status: "found", document: { title: "A", revision: 1 } });
    assert.deepEqual(bv.getSnapshot(), { status: "empty" });
  } finally {
    await av.close();
    await bv.close();
    await a.close();
    await b.close();
  }
});

void test("an uncertain write blocks every later write even after a successful read", async () => {
  let writes = 0;
  const composition = await createDocumentComposition({
    load: async () => ({ status: "empty" }),
    renameIfRevision: async () => {
      writes++;
      return { status: "unavailable" };
    },
  });
  try {
    assert.equal(
      (await composition.document.rename({ title: "First", expectedRevision: 0 })).status,
      "unavailable",
    );
    await composition.document.read();
    await assert.rejects(composition.document.rename({ title: "Second", expectedRevision: 0 }), {
      code: "document.write.uncertain",
    });
    assert.equal(writes, 1);
  } finally {
    await composition.close();
  }
});

void test("write admission is reserved before reading a command and capture failure is pre-entry", async () => {
  const store = createMemoryDocumentStore();
  let writes = 0;
  const composition = await createDocumentComposition({
    ...store,
    renameIfRevision: async (command) => {
      writes++;
      return store.renameIfRevision(command);
    },
  });
  try {
    await assert.rejects(
      composition.document.rename({
        get title(): string {
          throw new Error("Cannot capture title");
        },
        expectedRevision: 0,
      }),
      /Cannot capture title/u,
    );
    assert.equal(writes, 0);
    let nested: ReturnType<typeof composition.document.rename> | undefined;
    const outer = composition.document.rename({
      get title(): string {
        nested = composition.document.rename({ title: "Nested", expectedRevision: 0 });
        return "Outer";
      },
      expectedRevision: 0,
    });
    assert.ok(nested);
    assert.deepEqual(await nested, { status: "refused", reason: "write-in-progress" });
    assert.equal((await outer).status, "saved");
    assert.equal(writes, 1);
  } finally {
    await composition.close();
  }
});

void test("static activation cleanup debt preserves its original cause and an explicit retry", async () => {
  const real = createDocumentLifetime();
  const activationError = new Error("TEST activation failure");
  const cleanupError = new Error("TEST cleanup failure");
  let attempts = 0;
  const lifetime: ReturnType<typeof createDocumentLifetime> = {
    ...real,
    get resources(): typeof real.resources {
      throw activationError;
    },
    close: async () => {
      attempts++;
      if (attempts < 3) {
        throw cleanupError;
      }
      await real.close();
    },
  };
  try {
    await createDocumentCompositionForTest(createMemoryDocumentStore(), () => lifetime);
    assert.fail("Expected activation failure");
  } catch (error) {
    assert.ok(error instanceof DocumentCompositionStartError);
    assert.equal(error.cause, activationError);
    assert.equal(error.cleanupError, cleanupError);
    assert.equal(attempts, 1);
    await assert.rejects(error.retryCleanup(), cleanupError);
    assert.equal(attempts, 2);
    await error.retryCleanup();
    assert.equal(attempts, 3);
  }
});

void test("a static activation failure whose cleanup succeeds preserves the original error", async () => {
  const real = createDocumentLifetime();
  const activationError = new Error("TEST activation failure");
  const lifetime: ReturnType<typeof createDocumentLifetime> = {
    ...real,
    get resources(): typeof real.resources {
      throw activationError;
    },
  };
  await assert.rejects(
    createDocumentCompositionForTest(createMemoryDocumentStore(), () => lifetime),
    activationError,
  );
});
