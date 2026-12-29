import assert from "node:assert/strict";
import { test } from "node:test";
import { assemblyFor } from "@get-modular/assembly";
import type { DocumentCapabilities } from "@starter/document-gm-contracts";
import { documentEntry } from "../../packages/document-gm/dist/features/document/composition/document.module.js";
import { documentGroup } from "../../packages/document-gm/dist/features/document/composition/document.group.js";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { createDocumentComposition } from "@starter/document-gm";

test("the composed document uses the host store and preserves revision checks", async () => {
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

test("a missing store is refused before constructing the feature", async () => {
  const result = await assemblyFor<DocumentCapabilities>().prepare({
    profileId: "test/missing-store",
    modules: [documentGroup],
    roots: { document: documentEntry },
    inputs: {},
  });
  assert.equal(result.status, "failed");
  if (result.status !== "failed") {
    throw new Error("Expected an unresolved binding");
  }
  assert.equal(result.error.code, "assembly.prepare.unresolved-binding");
});

test("closing one composition leaves the borrowed store available for the next", async () => {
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

test("an unavailable read can be retried without replacing the composition", async () => {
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
