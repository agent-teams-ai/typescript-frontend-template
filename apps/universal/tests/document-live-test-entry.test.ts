import assert from "node:assert/strict";
import { test } from "node:test";
import { DocumentCapability } from "@starter/document-gm-contracts";
import { createMemoryDocumentStore } from "@starter/document/memory";
import {
  createDocumentPreparation,
  documentEntry,
  type DocumentOperation,
  type DocumentOperationResult,
} from "@starter/document-gm/live";
import type { BoundInvocation, PreparationContext } from "live-module-updates";
import { createDocumentTestEntryB } from "../composition/DocumentLiveTestEntryB.ts";
import { createDocumentLiveTestStore } from "../composition/DocumentLiveTestStore.ts";
import { createDocumentLiveTestTrace } from "../composition/DocumentLiveTestTrace.ts";

const context: PreparationContext = {
  domainId: "test/document",
  request: {
    attemptId: "attempt-b",
    candidate: {
      generationId: "b",
      closureId: "test/document/b",
      contract: { id: DocumentCapability.id, revision: "1" },
      profile: "cooperative-operation-v1",
    },
  },
  baseline: { domainId: "test/document", head: { generationId: "a", revision: "0" }, basis: "0" },
};
const invocation: BoundInvocation<readonly [DocumentOperation], DocumentOperationResult> = {
  generationId: "b",
  invoke: async () => {
    throw new Error("Unexpected nested invocation");
  },
};

void test("build-approved B prepares in real LMU custody over the borrowed Document store", async () => {
  const original = createMemoryDocumentStore();
  let finalizers = 0;
  const preparation = createDocumentPreparation(original, () =>
    createDocumentTestEntryB(() => {
      finalizers++;
    }),
  );
  const custody = preparation.open(context);
  try {
    const generation = await custody.prepare();
    assert.deepEqual(
      await generation.invoke(invocation, {
        kind: "rename",
        command: { title: "B test", expectedRevision: 0 },
      }),
      { kind: "rename", result: { status: "saved", document: { title: "B test", revision: 1 } } },
    );
  } finally {
    const close = await custody.close();
    assert.equal(close.complete, true);
    assert.equal(close.settled, true);
    assert.equal((await custody.close()).complete, true);
    assert.equal(finalizers, 1);
  }
  assert.deepEqual(await original.load(), {
    status: "found",
    document: { title: "B test", revision: 1 },
  });
});

void test("the held TEST read returns its captured value after a real concurrent save", async () => {
  const original = createMemoryDocumentStore();
  const controlled = createDocumentLiveTestStore(original);
  const hold = controlled.holdNextRead();
  const old = controlled.store.load();
  try {
    await hold.entered;
    assert.deepEqual(
      await controlled.store.renameIfRevision({ title: "New", expectedRevision: 0 }),
      { status: "saved", document: { title: "New", revision: 1 } },
    );
    hold.release();
    assert.deepEqual(await old, { status: "empty" });
    assert.deepEqual(await original.load(), {
      status: "found",
      document: { title: "New", revision: 1 },
    });
  } finally {
    hold.release();
  }
});

void test("TEST trace observes actual A and B invocation and custody finalizers", async () => {
  const store = createMemoryDocumentStore();
  const base = createDocumentPreparation(store, (candidate) =>
    candidate.closureId === "test/document/a"
      ? documentEntry
      : createDocumentTestEntryB(() => {
          trace.finalizedB();
        }),
  );
  const trace = createDocumentLiveTestTrace(base);
  const aContext: PreparationContext = {
    ...context,
    request: {
      ...context.request,
      candidate: { ...context.request.candidate, closureId: "test/document/a" },
    },
  };
  const a = trace.preparation.open(aContext);
  const b = trace.preparation.open(context);
  try {
    const preparedA = await a.prepare();
    const preparedB = await b.prepare();
    await preparedA.invoke(invocation, { kind: "read" });
    await preparedB.invoke(invocation, {
      kind: "rename",
      command: { title: "B", expectedRevision: 0 },
    });
    assert.equal(trace.snapshot().a.reads, 1);
    assert.equal(trace.snapshot().b.writes, 1);
  } finally {
    assert.equal((await a.close()).complete, true);
    assert.equal((await b.close()).complete, true);
  }
  const finished = trace.snapshot();
  assert.equal(finished.a.closeCalls, 1);
  assert.equal(finished.a.closed, 1);
  assert.equal(finished.b.closeCalls, 1);
  assert.equal(finished.b.closed, 1);
  assert.equal(finished.b.finalizers, 1);
});
