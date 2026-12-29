import assert from "node:assert/strict";
import { test } from "node:test";
import { declareModule, implement } from "@get-modular/assembly";
import { required } from "@get-modular/core";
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
import type { DocumentOperation, DocumentOperationResult } from "@starter/document-gm/live";

const context: PreparationContext = {
  domainId: "test/document",
  request: {
    attemptId: "attempt-a",
    candidate: {
      generationId: "a",
      closureId: "test/document/a",
      contract: { id: "starter/document", revision: "1" },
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
