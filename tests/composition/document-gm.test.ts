import assert from "node:assert/strict";
import { test } from "node:test";
import { assemblyFor, declareModule, formatFailure, input } from "@get-modular/assembly";
import { StoreCapability, type DocumentCapabilities } from "@starter/document-gm-contracts";
import { documentEntry } from "../../packages/document-gm/dist/features/document/composition/document.module.js";
import { documentGroup } from "../../packages/document-gm/dist/features/document/composition/document.group.js";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { createDocumentComposition } from "@starter/document-gm";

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
      consumerImplementationId: "starter/document/portable",
      slotId: "store",
      capabilityId: "starter/document-store",
      cardinality: "required",
      groupPath: ["document"],
      candidates: ["test/first/selected", "test/second/selected"],
    },
  ]);
  const diagnostic = formatFailure(result, { includeAuthoringContext: true });
  assert.match(diagnostic, /choose a provider/u);
  assert.match(diagnostic, /starter\/document\/portable/u);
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
