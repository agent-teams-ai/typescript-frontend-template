import assert from "node:assert/strict";
import { test } from "node:test";
import { createUpdateRuntime, type UpdateAuthority } from "live-module-updates";
import { createScope } from "@get-modular/resources";
import { createLiveDocumentSessionForTest } from "@starter/document-gm/testing";
import { type DocumentOperation, type DocumentOperationResult } from "@starter/document-gm/live";

type Options = {
  readonly read: UpdateAuthority["read"];
  readonly invoke: (operation: DocumentOperation) => Promise<DocumentOperationResult>;
  readonly release: () => Promise<{
    complete: boolean;
    settled: boolean;
    debts: readonly unknown[];
  }>;
};
function createTestRuntime(options: Options) {
  return createUpdateRuntime<readonly [DocumentOperation], DocumentOperationResult>({
    domainId: "test",
    authority: {
      read: options.read,
      publish: () => ({ status: "unknown" }),
      lookup: () => ({ status: "unknown" }),
    },
    compatibility: { check: () => ({ status: "compatible" }) },
    preparation: {
      open: () => {
        throw new Error("No update is requested in this test");
      },
    },
    limits: { maxAttempts: 4, maxCandidates: 1, maxRetainedPredecessors: 1, maxActiveWork: 3 },
    initial: {
      candidate: {
        generationId: "a",
        closureId: "test/a",
        contract: { id: "starter/document", revision: "1" },
        profile: "cooperative-operation-v1",
      },
      invoke: async (_context, operation) => await options.invoke(operation),
      release: options.release,
    },
  });
}
const authority = () => ({
  domainId: "test",
  head: { generationId: "a", revision: "0" },
  basis: "test",
});

void test("close and retry both drain a still-active wrapper without losing a waiter", async () => {
  const entered = Promise.withResolvers<void>();
  const proceed = Promise.withResolvers<void>();
  const observed = Promise.withResolvers<void>();
  let nativeClose: ReturnType<typeof runtime.close> | undefined;
  const runtime = createTestRuntime({
    read: authority,
    invoke: async (operation) => {
      entered.resolve();
      await proceed.promise;
      return operation.kind === "read"
        ? { kind: "read", result: { status: "empty" } }
        : { kind: "rename", result: { status: "unavailable" } };
    },
    release: async () => ({ complete: true, settled: true, debts: [] }),
  });
  const session = await createLiveDocumentSessionForTest(
    {
      ...runtime,
      close: () => {
        nativeClose = runtime.close();
        // TEST simulates an early incomplete observation, never proof of release.
        return Promise.resolve({ complete: false, snapshot: runtime.inspect() });
      },
    },
    {
      owner: createScope({ name: "test-owner" }),
      subscribers: createScope({ name: "test-subscribers" }),
      closeObserved: observed,
    },
  );
  const pending = session.document.read();
  await entered.promise;
  const closing = session.close();
  await observed.promise;
  const retry = session.retryCleanup();
  proceed.resolve();
  await pending;
  const [first, second] = await Promise.all([closing, retry]);
  assert.equal(first.original.status, "fulfilled");
  assert.equal(first.original.value.complete, false);
  assert.equal(second.original, first.original);
  await nativeClose;
  assert.equal((await session.retryCleanup()).ownerReleased, true);
});
