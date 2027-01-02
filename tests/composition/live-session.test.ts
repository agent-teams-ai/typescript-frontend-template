import assert from "node:assert/strict";
import { test } from "node:test";
import { createUpdateRuntime, type UpdateAuthority } from "live-module-updates";
import { createScope, type Scope } from "@get-modular/resources";
import { delivered } from "@get-modular/observation/testing";
import { createLiveDocumentSessionForTest } from "@starter/document-gm/testing";
import {
  createLiveDocumentSession,
  LiveDocumentSessionStartError,
  type DocumentOperation,
  type DocumentOperationResult,
} from "@starter/document-gm/live";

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

void test("real LMU refusal does not poison session; view detaches before an admitted write drains", async () => {
  const entered = Promise.withResolvers<void>();
  const proceed = Promise.withResolvers<void>();
  let disconnected = false;
  let writes = 0;
  let releases = 0;
  const runtime = createTestRuntime({
    read: () => {
      if (disconnected) {
        throw new Error("TEST authority unavailable");
      }
      return authority();
    },
    invoke: async (operation) => {
      if (operation.kind === "read") {
        return { kind: "read", result: { status: "empty" } };
      }
      writes++;
      entered.resolve();
      await proceed.promise;
      return {
        kind: "rename",
        result: { status: "saved", document: { title: operation.command.title, revision: 1 } },
      };
    },
    release: async () => {
      releases++;
      return { complete: true, settled: true, debts: [] };
    },
  });
  const session = await createLiveDocumentSession(runtime);
  const view = session.views.open();
  try {
    await session.document.read();
    disconnected = true;
    assert.deepEqual(await session.document.rename({ title: "First", expectedRevision: 0 }), {
      status: "refused",
      reason: "generation-unavailable",
    });
    assert.equal(writes, 0);
    disconnected = false;
    const pending = session.document.rename({ title: "First", expectedRevision: 0 });
    await entered.promise;
    const closing = session.close();
    assert.throws(() => view.getSnapshot());
    let closed = false;
    void closing.then(() => {
      closed = true;
      return null;
    });
    await Promise.resolve();
    assert.equal(closed, false);
    proceed.resolve();
    assert.equal((await pending).status, "saved");
    const result = await closing;
    assert.equal(result.original.status, "fulfilled");
    assert.equal(result.original.value.complete, true);
    assert.equal(result.ownerReleased, true);
    assert.equal(releases, 1);
    await session.close();
    assert.equal(releases, 1);
  } finally {
    proceed.resolve();
    await session.close();
  }
});

void test("real LMU cleanup debt retains the original close and requires explicit retry", async () => {
  let releases = 0;
  const runtime = createTestRuntime({
    read: authority,
    invoke: async () => ({ kind: "read", result: { status: "empty" } }),
    release: async () =>
      ++releases === 1
        ? { complete: false, settled: true, debts: ["TEST debt"] }
        : { complete: true, settled: true, debts: [] },
  });
  const session = await createLiveDocumentSession(runtime);
  const closed = await session.close();
  assert.equal(closed.original.status, "fulfilled");
  assert.equal(closed.original.value.complete, false);
  assert.equal(closed.ownerReleased, false);
  assert.equal(releases, 1);
  const retry = session.retryCleanup();
  assert.equal(session.retryCleanup(), retry);
  const retried = await retry;
  assert.equal(retried.original.status, "fulfilled");
  assert.equal(retried.original.value.complete, false);
  assert.equal(retried.current.status, "fulfilled");
  assert.equal(retried.current.value.ownershipReleased, true);
  assert.equal(retried.ownerReleased, true);
  assert.equal(releases, 2);
});

void test("a failed admitted write remains uncertain even after a later successful read", async () => {
  let writes = 0;
  const runtime = createTestRuntime({
    read: authority,
    invoke: async (operation) => {
      if (operation.kind === "rename") {
        writes++;
        throw new Error("TEST provider lost reply");
      }
      return { kind: "read", result: { status: "empty" } };
    },
    release: async () => ({ complete: true, settled: true, debts: [] }),
  });
  const session = await createLiveDocumentSession(runtime);
  try {
    await assert.rejects(session.document.rename({ title: "First", expectedRevision: 0 }));
    await session.document.read();
    await assert.rejects(session.document.rename({ title: "Second", expectedRevision: 0 }), {
      code: "document.write.uncertain",
    });
    assert.equal(writes, 1);
  } finally {
    await session.close();
  }
});

void test("real LMU swap keeps one confirmed owner and rejects a delayed stale read", async () => {
  const entered = Promise.withResolvers<void>();
  const releaseRead = Promise.withResolvers<void>();
  const released: string[] = [];
  let head = { generationId: "a", revision: "0" };
  const snapshot = () => ({ domainId: "test", head, basis: "test" });
  const runtime = createUpdateRuntime<readonly [DocumentOperation], DocumentOperationResult>({
    domainId: "test",
    authority: {
      read: snapshot,
      publish: (request) => {
        const previousHead = head;
        head = { generationId: request.candidate.generationId, revision: "1" };
        return { status: "committed", request, previousHead, head };
      },
      lookup: () => ({ status: "unknown" }),
    },
    compatibility: { check: () => ({ status: "compatible" }) },
    preparation: {
      open: () => ({
        prepare: () => ({
          invoke: (_context, operation) =>
            operation.kind === "rename"
              ? {
                  kind: "rename",
                  result: {
                    status: "saved",
                    document: { title: operation.command.title, revision: 1 },
                  },
                }
              : { kind: "read", result: { status: "empty" } },
        }),
        close: async () => {
          released.push("b");
          return { complete: true, settled: true, debts: [] };
        },
      }),
    },
    limits: { maxAttempts: 4, maxCandidates: 1, maxRetainedPredecessors: 1, maxActiveWork: 3 },
    initial: {
      candidate: {
        generationId: "a",
        closureId: "test/a",
        contract: { id: "starter/document", revision: "1" },
        profile: "cooperative-operation-v1",
      },
      invoke: async () => {
        entered.resolve();
        await releaseRead.promise;
        return { kind: "read", result: { status: "empty" } };
      },
      release: async () => {
        released.push("a");
        return { complete: true, settled: true, debts: [] };
      },
    },
  });
  const session = await createLiveDocumentSession(runtime);
  const view = session.views.open();
  try {
    const oldRead = session.document.read();
    await entered.promise;
    const update = runtime.startUpdate({
      attemptId: "test-b",
      candidate: {
        generationId: "b",
        closureId: "test/b",
        contract: { id: "starter/document", revision: "1" },
        profile: "cooperative-operation-v1",
      },
    });
    if (update.status === "refused") {
      throw new Error("TEST update refused");
    }
    assert.equal((await update.handle.firstPublication).status, "committed");
    assert.equal(
      (await session.document.rename({ title: "New", expectedRevision: 0 })).status,
      "saved",
    );
    releaseRead.resolve();
    assert.equal((await oldRead).status, "empty");
    assert.deepEqual(view.getSnapshot(), {
      status: "found",
      document: { title: "New", revision: 1 },
    });
    await update.handle.completion;
    assert.deepEqual(released, ["a"]);
  } finally {
    releaseRead.resolve();
    await session.close();
  }
  assert.deepEqual(released, ["a", "b"]);
});

void test("reentrant close retains the original close flight and releases once", async () => {
  let releases = 0;
  let reentrant: Promise<unknown> | undefined;
  let session: Awaited<ReturnType<typeof createLiveDocumentSession>>;
  const runtime = createTestRuntime({
    read: authority,
    invoke: async () => ({ kind: "read", result: { status: "empty" } }),
    release: async () => {
      releases++;
      reentrant = session.close();
      return { complete: true, settled: true, debts: [] };
    },
  });
  session = await createLiveDocumentSession(runtime);
  const first = session.close();
  await first;
  assert.equal(first, reentrant);
  assert.equal(releases, 1);
});

void test("a rejected close retains its error and recovers only after actual LMU closure", async () => {
  const runtime = createTestRuntime({
    read: authority,
    invoke: async () => ({ kind: "read", result: { status: "empty" } }),
    release: async () => ({ complete: true, settled: true, debts: [] }),
  });
  const closeError = new Error("TEST close observation failed");
  const session = await createLiveDocumentSession({
    ...runtime,
    close: async () => {
      await runtime.close();
      throw closeError;
    },
  });
  const close = await session.close();
  assert.equal(close.original.status, "rejected");
  assert.equal(close.original.reason, closeError);
  assert.equal(close.ownerReleased, false);
  const retried = await session.retryCleanup();
  assert.equal(retried.original.status, "rejected");
  assert.equal(retried.original.reason, closeError);
  assert.equal(retried.current.status, "fulfilled");
  assert.equal(retried.ownerReleased, true);
});

void test("a rejected close before admission closure retries the actual close", async () => {
  const runtime = createTestRuntime({
    read: authority,
    invoke: async () => ({ kind: "read", result: { status: "empty" } }),
    release: async () => ({ complete: true, settled: true, debts: [] }),
  });
  const closeError = new Error("TEST close not started");
  let attempts = 0;
  const session = await createLiveDocumentSession({
    ...runtime,
    close: async () => {
      attempts++;
      if (attempts === 1) {
        throw closeError;
      }
      return await runtime.close();
    },
  });
  const close = await session.close();
  assert.equal(close.original.status, "rejected");
  assert.equal(close.original.reason, closeError);
  const retry = await session.retryCleanup();
  assert.equal(retry.current.status, "fulfilled");
  assert.equal(retry.original.status, "rejected");
  assert.equal(retry.original.reason, closeError);
  assert.equal(retry.ownerReleased, true);
  assert.equal(attempts, 2);
});

function failFirstClose(scope: Scope, error: Error, calls: { value: number }): Scope {
  return {
    resources: scope.resources,
    control: {
      close: async (options) => {
        calls.value++;
        if (calls.value === 1) {
          throw error;
        }
        return await scope.control.close(options);
      },
      [Symbol.asyncDispose]: async () => {
        await scope.control.close();
      },
    },
  };
}

for (const failed of ["owner", "subscribers"] as const) {
  void test(`a rejected ${failed} close retains owner until explicit retry`, async () => {
    let releases = 0;
    const runtime = createTestRuntime({
      read: authority,
      invoke: async () => ({ kind: "read", result: { status: "empty" } }),
      release: async () => {
        releases++;
        return { complete: true, settled: true, debts: [] };
      },
    });
    const error = new Error(`TEST ${failed} close failed`);
    const calls = { value: 0 };
    const owner = createScope({ name: "test-owner" });
    const subscribers = createScope({ name: "test-subscribers" });
    const session = await createLiveDocumentSessionForTest(runtime, {
      owner: failed === "owner" ? failFirstClose(owner, error, calls) : owner,
      subscribers:
        failed === "subscribers" ? failFirstClose(subscribers, error, calls) : subscribers,
    });
    const originalFlight = session.close();
    const original = await originalFlight;
    const failedObservation = failed === "owner" ? original.owner : original.views;
    assert.equal(failedObservation.status, "rejected");
    assert.equal(failedObservation.reason, error);
    assert.equal(original.ownerReleased, false);
    assert.equal(session.close(), originalFlight);
    const retry = session.retryCleanup();
    assert.equal(session.retryCleanup(), retry);
    const result = await retry;
    assert.equal(result.ownerReleased, true);
    assert.equal(result.original, original.original);
    assert.equal(calls.value, 2);
    assert.equal(releases, 1);
  });
}

void test("startup failure retains its original cause and a cleanup debt retry", async () => {
  const runtime = createTestRuntime({
    read: authority,
    invoke: async () => ({ kind: "read", result: { status: "empty" } }),
    release: async () => ({ complete: true, settled: true, debts: [] }),
  });
  const startupError = new Error("TEST startup failed");
  const cleanupError = new Error("TEST owner close failed");
  const calls = { value: 0 };
  const owned = failFirstClose(createScope({ name: "test-owner" }), cleanupError, calls);
  const brokenOwner: Scope = {
    get resources(): Scope["resources"] {
      throw startupError;
    },
    control: owned.control,
  };
  try {
    await createLiveDocumentSessionForTest(runtime, {
      owner: brokenOwner,
      subscribers: createScope({ name: "test-subscribers" }),
    });
    assert.fail("Expected startup failure");
  } catch (error) {
    assert.ok(error instanceof LiveDocumentSessionStartError);
    assert.equal(error.cause, startupError);
    assert.equal(error.cleanup.owner.status, "rejected");
    assert.equal(error.cleanup.owner.reason, cleanupError);
    assert.equal(error.cleanup.ownerReleased, false);
    const retried = await error.retryCleanup();
    assert.equal(retried.ownerReleased, true);
    assert.equal(calls.value, 2);
  }
});

void test("a subscriber close failure cannot deliver a held write after session close", async () => {
  const entered = Promise.withResolvers<void>();
  const proceed = Promise.withResolvers<void>();
  const runtime = createTestRuntime({
    read: authority,
    invoke: async (operation) => {
      if (operation.kind === "read") {
        return { kind: "read", result: { status: "empty" } };
      }
      entered.resolve();
      await proceed.promise;
      return {
        kind: "rename",
        result: { status: "saved", document: { title: operation.command.title, revision: 1 } },
      };
    },
    release: async () => ({ complete: true, settled: true, debts: [] }),
  });
  const calls = { value: 0 };
  const session = await createLiveDocumentSessionForTest(runtime, {
    owner: createScope({ name: "test-owner" }),
    subscribers: failFirstClose(
      createScope({ name: "test-subscribers" }),
      new Error("TEST close failed"),
      calls,
    ),
  });
  let notifications = 0;
  const view = session.views.open();
  try {
    await session.document.read();
    await delivered();
    view.subscribe(() => {
      notifications++;
    });
    const pending = session.document.rename({ title: "Held", expectedRevision: 0 });
    await entered.promise;
    const close = session.close();
    assert.throws(() => view.getSnapshot());
    proceed.resolve();
    assert.equal((await pending).status, "saved");
    const result = await close;
    await delivered();
    assert.equal(notifications, 0);
    assert.equal(result.views.status, "rejected");
    assert.equal(result.ownerReleased, false);
    assert.equal((await session.retryCleanup()).ownerReleased, true);
  } finally {
    proceed.resolve();
  }
});
