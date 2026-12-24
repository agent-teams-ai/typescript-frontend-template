import assert from "node:assert/strict";
import test from "node:test";
import { assemblyFor, declareModule, implement } from "@get-modular/assembly";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { documentEntry, documentGroup, type DocumentCapabilities } from "@starter/document-gm";
import { borrowedStoreInput, runDocument } from "@starter/document-gm/host";

await test("the GM Host snapshots a mutable command before preparation", async () => {
  const store = createMemoryDocumentStore();
  const command = { title: "Accepted before preparation", expectedRevision: 0 };
  const pending = runDocument(store, command);
  command.title = "Changed after invocation";
  command.expectedRevision = 50;
  assert.deepEqual(await pending, {
    status: "saved",
    document: { title: "Accepted before preparation", revision: 1 },
  });
});

await test("two GM activations borrow the same Host-owned store and preserve its revision", async () => {
  const store = createMemoryDocumentStore();
  assert.deepEqual(await runDocument(store, { title: "First activation", expectedRevision: 0 }), {
    status: "saved",
    document: { title: "First activation", revision: 1 },
  });
  assert.deepEqual(await runDocument(store, { title: "Second activation", expectedRevision: 1 }), {
    status: "saved",
    document: { title: "Second activation", revision: 2 },
  });
  assert.deepEqual(await store.load(), {
    status: "found",
    document: { title: "Second activation", revision: 2 },
  });
});

await test("missing or wrong required store wiring is refused before any factory executes", async () => {
  let factoryCalls = 0;
  const probe = implement<DocumentCapabilities>()(
    declareModule({
      moduleId: "test/probe",
      implementationId: "test/probe/default",
      owner: { authority: "test", path: ["preparation"] },
      provides: [],
      slots: [],
    }),
    async () => {
      factoryCalls += 1;
      return { instance: {}, capabilities: {} };
    },
  );
  const result = await assemblyFor<DocumentCapabilities>().prepare({
    profileId: "test/missing-store",
    modules: [documentGroup, probe],
    roots: { document: documentEntry, probe },
    inputs: {},
  });
  assert.ok(result.status === "failed");
  assert.equal(result.error.code, "assembly.prepare.unresolved-binding");
  assert.deepEqual(result.error.cause, [
    {
      consumerImplementationId: "starter/document/portable",
      slotId: "store",
      capabilityId: "starter/document-store",
      cardinality: "required",
      groupPath: ["document"],
      candidates: [],
    },
  ]);
  assert.equal(factoryCalls, 0);
  const wrong = await assemblyFor<DocumentCapabilities>().prepare({
    profileId: "test/wrong-store",
    modules: [documentGroup, probe],
    roots: { document: documentEntry, probe },
    inputs: { store: borrowedStoreInput },
    bindings: [
      {
        consumerImplementationId: "starter/document/portable",
        slotId: "store",
        providerImplementationIds: ["test/probe/default"],
      },
    ],
  });
  assert.ok(wrong.status === "failed");
  assert.equal(wrong.error.code, "assembly.prepare.core-rejected");
  assert.equal(factoryCalls, 0);
});
