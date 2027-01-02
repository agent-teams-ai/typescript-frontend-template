import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { DocumentCapability } from "@starter/document-gm-contracts";
import {
  createDocumentPreparation,
  documentEntry,
  type DocumentOperation,
  type DocumentOperationResult,
} from "@starter/document-gm/live";
import type { BoundInvocation, PreparationContext } from "live-module-updates";
import { documentV2Entry } from "../composition/DocumentProductEntryV2.ts";

void test("both product generations use real Document custody and the same store", async () => {
  const store = createMemoryDocumentStore();
  const contract = { id: DocumentCapability.id, revision: String(DocumentCapability.revision) };
  const context = (generationId: string): PreparationContext => ({
    domainId: "product/document",
    request: {
      attemptId: `attempt-${generationId}`,
      candidate: {
        generationId,
        closureId: generationId,
        contract,
        profile: "cooperative-operation-v1",
      },
    },
    baseline: {
      domainId: "product/document",
      head: { generationId: "initial", revision: "0" },
      basis: "0",
    },
  });
  const invocation: BoundInvocation<readonly [DocumentOperation], DocumentOperationResult> = {
    generationId: "initial",
    invoke: async () => {
      throw new Error("Unexpected nested invocation");
    },
  };
  const a = createDocumentPreparation(store, () => documentEntry).open(context("a"));
  const b = createDocumentPreparation(store, () => documentV2Entry).open(context("b"));
  try {
    const first = await a.prepare();
    const second = await b.prepare();
    const decomposed = "Cafe\u0301";
    assert.deepEqual(
      await first.invoke(invocation, {
        kind: "rename",
        command: { title: decomposed, expectedRevision: 0 },
      }),
      { kind: "rename", result: { status: "saved", document: { title: decomposed, revision: 1 } } },
    );
    assert.deepEqual(
      await second.invoke(invocation, {
        kind: "rename",
        command: { title: decomposed, expectedRevision: 1 },
      }),
      { kind: "rename", result: { status: "saved", document: { title: decomposed, revision: 2 } } },
    );
  } finally {
    assert.equal((await a.close()).complete, true);
    assert.equal((await b.close()).complete, true);
  }
});
