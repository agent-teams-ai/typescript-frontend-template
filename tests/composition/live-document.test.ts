import assert from "node:assert/strict";
import { test } from "node:test";
import { declareModule, implement, type ModuleEntry, type NoScope } from "@get-modular/assembly";
import { required, type ModuleDeclaration } from "@get-modular/core";
import { scoped } from "@get-modular/resources";
import { createDocument } from "@starter/document";
import { createMemoryDocumentStore } from "@starter/document/memory";
import {
  DocumentCapability,
  StoreCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";
import { createDocumentPreparation } from "@starter/document-gm/live";
import { documentEntry } from "@starter/document-gm/testing";
import type { BoundInvocation, PreparationContext } from "live-module-updates";
import type {
  DocumentOperation,
  DocumentOperationResult,
  LiveDocumentEntry,
} from "@starter/document-gm/live";
import type { DocumentApi } from "@starter/document-contracts";

type AssertFalse<T extends false> = T;
type AssertTrue<T extends true> = T;
type ActualDeclaration = typeof documentEntry.declaration;
type ActualStoreSlot = ActualDeclaration["slots"][0];
type WithSlots<Slots extends ModuleDeclaration["slots"]> = Omit<ActualDeclaration, "slots"> & {
  readonly slots: Slots;
};
type EntryFor<D extends ModuleDeclaration, C = DocumentCapabilities> = ModuleEntry<
  C,
  D,
  DocumentApi,
  NoScope
>;
type WrongName = Omit<ActualStoreSlot, "slotId"> & { readonly slotId: "wrong" };
type WrongCapability = Omit<ActualStoreSlot, "capabilityId"> & {
  readonly capabilityId: "wrong/store";
};
type WrongPort = Omit<DocumentCapabilities, typeof StoreCapability.id> & {
  readonly [StoreCapability.id]: {
    readonly value: { readonly load: () => Promise<string> };
    readonly compatibility: DocumentCapabilities[typeof StoreCapability.id]["compatibility"];
  };
};

/** Contract-derived boundaries accept the original and reject altered declarations. */
export type AcceptActualLiveEntry = AssertTrue<
  typeof documentEntry extends LiveDocumentEntry ? true : false
>;
export type RejectRenamedStore = AssertFalse<
  EntryFor<WithSlots<readonly [WrongName]>> extends LiveDocumentEntry ? true : false
>;
export type RejectMissingStore = AssertFalse<
  EntryFor<WithSlots<readonly []>> extends LiveDocumentEntry ? true : false
>;
export type RejectWrongStoreCapability = AssertFalse<
  EntryFor<WithSlots<readonly [WrongCapability]>> extends LiveDocumentEntry ? true : false
>;
export type RejectExtraStore = AssertFalse<
  EntryFor<WithSlots<readonly [ActualStoreSlot, ActualStoreSlot]>> extends LiveDocumentEntry
    ? true
    : false
>;
export type RejectIncompatibleStorePort = AssertFalse<
  EntryFor<ActualDeclaration, WrongPort> extends LiveDocumentEntry ? true : false
>;
/** A declaration with unknown capability dependencies must not be accepted. */
export type RejectUnboundedLiveEntry = AssertFalse<
  ModuleEntry<
    DocumentCapabilities,
    ModuleDeclaration,
    DocumentApi,
    NoScope
  > extends LiveDocumentEntry
    ? true
    : false
>;

const context: PreparationContext = {
  domainId: "test/document",
  request: {
    attemptId: "attempt-a",
    candidate: {
      generationId: "a",
      closureId: "test/document/a",
      contract: { id: DocumentCapability.id, revision: "1" },
      profile: "cooperative-operation-v1",
    },
  },
  baseline: {
    domainId: "test/document",
    head: { generationId: "previous", revision: "0" },
    basis: "0",
  },
};
const invocation: BoundInvocation<readonly [DocumentOperation], DocumentOperationResult> = {
  generationId: "a",
  invoke: async () => {
    throw new Error("Unexpected nested invocation");
  },
};

void test("LMU custody prepares both document operations over the borrowed store", async () => {
  const store = createMemoryDocumentStore();
  let loaded = 0;
  const preparation = createDocumentPreparation(store, () => {
    loaded++;
    return documentEntry;
  });
  const custody = preparation.open(context);
  assert.equal(loaded, 0);
  try {
    const generation = await custody.prepare();
    assert.equal(loaded, 1);
    const read = await generation.invoke(invocation, { kind: "read" });
    assert.deepEqual(read, {
      kind: "read",
      result: { status: "empty" },
    });
    assert.ok(Object.isFrozen(read));
    assert.ok(Object.isFrozen(read.result));
    assert.deepEqual(
      await generation.invoke(invocation, {
        kind: "rename",
        command: { title: "Live", expectedRevision: 0 },
      }),
      { kind: "rename", result: { status: "saved", document: { title: "Live", revision: 1 } } },
    );
  } finally {
    assert.equal((await custody.close()).complete, true);
  }
  assert.deepEqual(await store.load(), {
    status: "found",
    document: { title: "Live", revision: 1 },
  });
});

void test("a candidate load failure closes custody without touching the borrowed store", async () => {
  const store = createMemoryDocumentStore();
  const custody = createDocumentPreparation(store, () => {
    throw new Error("Candidate was not admitted");
  }).open(context);
  await assert.rejects(async () => await custody.prepare(), /Candidate was not admitted/u);
  assert.equal((await custody.close()).complete, true);
  assert.deepEqual(await store.load(), { status: "empty" });
});

void test("a candidate arriving after custody closes is never returned for invocation", async () => {
  const store = createMemoryDocumentStore();
  const pendingLoad = Promise.withResolvers<typeof documentEntry>();
  const custody = createDocumentPreparation(store, () => pendingLoad.promise).open(context);
  const preparing = Promise.resolve(custody.prepare());
  const refused = assert.rejects(preparing, { code: "document.custody.closed" });
  assert.equal((await custody.close()).complete, true);
  pendingLoad.resolve(documentEntry);
  await refused;
  assert.deepEqual(await store.load(), { status: "empty" });
});

void test("a late scoped acquisition is released before custody reports completion", async () => {
  const store = createMemoryDocumentStore();
  const opening = Promise.withResolvers<string>();
  const started = Promise.withResolvers<void>();
  let releases = 0;
  const custody = createDocumentPreparation(store, async (_candidate, resources) => {
    await resources.setup({
      name: "late-resource",
      setup: () => {
        started.resolve();
        return opening.promise;
      },
      cleanup: () => {
        releases++;
      },
    });
    return documentEntry;
  }).open(context);
  const preparing = Promise.resolve(custody.prepare());
  const refused = assert.rejects(preparing, { code: "resources.scope.closed" });
  await started.promise;
  const closing = custody.close();
  assert.equal(releases, 0);
  opening.resolve("acquired");
  await refused;
  assert.equal((await closing).complete, true);
  assert.equal(releases, 1);
  assert.deepEqual(await store.load(), { status: "empty" });
});

void test("LMU custody releases a resource-owning GM generation", async () => {
  const store = createMemoryDocumentStore();
  let releases = 0;
  const declaration = declareModule({
    moduleId: "test/document",
    implementationId: "test/document/scoped",
    owner: { authority: "test", path: ["document"] },
    provides: [DocumentCapability.provide()],
    slots: [StoreCapability.slot("store", required())],
  });
  const entry = implement<DocumentCapabilities>()(
    declaration,
    async ({ store: borrowed }, { resources }) => {
      await resources.setup({
        name: "generation-resource",
        setup: () => "acquired",
        cleanup: () => {
          releases++;
        },
      });
      const instance = createDocument(borrowed);
      return { instance, capabilities: { [DocumentCapability.id]: instance } };
    },
    scoped,
  );
  const custody = createDocumentPreparation(store, () => entry).open(context);
  const generation = await custody.prepare();
  assert.deepEqual(await generation.invoke(invocation, { kind: "read" }), {
    kind: "read",
    result: { status: "empty" },
  });
  assert.equal((await custody.close()).complete, true);
  assert.equal((await custody.close()).complete, true);
  assert.equal(releases, 1);
});

void test("a candidate with the wrong contract is rejected before loading", async () => {
  let loads = 0;
  const badContext: PreparationContext = {
    ...context,
    request: {
      ...context.request,
      candidate: {
        ...context.request.candidate,
        contract: { id: DocumentCapability.id, revision: "2" },
      },
    },
  };
  const custody = createDocumentPreparation(createMemoryDocumentStore(), () => {
    loads++;
    return documentEntry;
  }).open(badContext);
  await assert.rejects(async () => custody.prepare(), { code: "document.admission.invalid" });
  assert.equal(loads, 0);
  assert.equal((await custody.close()).complete, true);
});

void test("generation provider and store policy are checked before the factory runs", async () => {
  const declaration = documentEntry.declaration;
  const provider = declaration.provides[0];
  const slot = declaration.slots[0];
  const cases = [
    {
      ...declaration,
      provides: [
        { ...provider, compatibility: { ...provider.compatibility, token: "starter/document/r2" } },
      ],
    },
    { ...declaration, provides: [{ ...provider, capabilityId: "other/document" }] },
    {
      ...declaration,
      slots: [
        { ...slot, compatibility: { ...slot.compatibility, token: "starter/document-store/r2" } },
      ],
    },
    { ...declaration, slots: [{ ...slot, cardinality: { kind: "optional" } }] },
    { ...declaration, slots: [{ ...slot, slotId: "other" }] },
    { ...declaration, slots: [slot, slot] },
    { ...declaration, provides: [] },
  ];
  for (const badDeclaration of cases) {
    let constructed = 0;
    let storeCalls = 0;
    const entry = {
      ...documentEntry,
      declaration: badDeclaration,
      factory: async () => {
        constructed++;
        throw new Error("Unexpected construction");
      },
    } as unknown as LiveDocumentEntry;
    const custody = createDocumentPreparation(
      {
        load: async () => {
          storeCalls++;
          return { status: "empty" };
        },
        renameIfRevision: async () => {
          storeCalls++;
          return { status: "unavailable" };
        },
      },
      () => entry,
    ).open(context);
    await assert.rejects(async () => custody.prepare(), { code: "document.admission.invalid" });
    assert.equal(constructed, 0);
    assert.equal(storeCalls, 0);
    assert.equal((await custody.close()).complete, true);
  }
});

void test("a generation's typed refusal survives operation result validation", async () => {
  const declaration = declareModule({
    moduleId: "test/refusing-document",
    implementationId: "test/refusing-document/default",
    owner: { authority: "test", path: ["document"] },
    provides: [DocumentCapability.provide()],
    slots: [StoreCapability.slot("store", required())],
  });
  const entry = implement<DocumentCapabilities>()(declaration, async ({ store }) => {
    const document: DocumentApi = {
      read: store.load,
      rename: async () => ({ status: "refused", reason: "write-in-progress" }),
    };
    return { instance: document, capabilities: { [DocumentCapability.id]: document } };
  });
  const custody = createDocumentPreparation(createMemoryDocumentStore(), () => entry).open(context);
  try {
    const generation = await custody.prepare();
    assert.deepEqual(
      await generation.invoke(invocation, {
        kind: "rename",
        command: { title: "Draft", expectedRevision: 0 },
      }),
      {
        kind: "rename",
        result: { status: "refused", reason: "write-in-progress" },
      },
    );
  } finally {
    assert.equal((await custody.close()).complete, true);
  }
});
