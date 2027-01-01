import assert from "node:assert/strict";
import { DocumentCapability } from "@starter/document-gm-contracts";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { createDocumentPreparation, createLiveDocumentFacade } from "@starter/document-gm/live";
import { documentEntry } from "@starter/document-gm/testing";

const store = createMemoryDocumentStore();
const custody = createDocumentPreparation(store, () => documentEntry).open({
  domainId: "installed/document",
  request: {
    attemptId: "initial",
    candidate: {
      generationId: "a",
      closureId: "installed/document/a",
      contract: { id: DocumentCapability.id, revision: "1" },
      profile: "cooperative-operation-v1",
    },
  },
  baseline: {
    domainId: "installed/document",
    head: { generationId: "old", revision: "0" },
    basis: "0",
  },
});
try {
  const generation = await custody.prepare();
  const context = {
    generationId: "a",
    invoke: async () => {
      throw new Error("Unexpected nested invocation");
    },
  };
  const result = await generation.invoke(context, {
    kind: "rename",
    command: { title: "Installed live", expectedRevision: 0 },
  });
  assert.deepEqual(result, {
    kind: "rename",
    result: { status: "saved", document: { title: "Installed live", revision: 1 } },
  });
} finally {
  assert.equal((await custody.close()).complete, true);
}

const facade = createLiveDocumentFacade({
  invoke: async () => ({
    status: "returned",
    generationId: "a",
    value: { kind: "read", result: { status: "empty" } },
  }),
});
assert.deepEqual(await facade.read(), { status: "empty" });
