import assert from "node:assert/strict";
import { test } from "node:test";

const fail = (error: unknown) => assert.fail(String(error));

void test("owner serializes a strict remount behind a late setup and its actual close", async () => {
  const { createDocumentSessionOwner } = await import("../composition/DocumentSessionOwner.ts");
  const first = Promise.withResolvers<{
    id: string;
    close(): Promise<void>;
    retryCleanup(): Promise<void>;
  }>();
  const closedFirst = Promise.withResolvers<void>();
  const opened: string[] = [];
  const published: string[] = [];
  let calls = 0;
  let firstCloses = 0;
  const owner = createDocumentSessionOwner(async () => {
    calls++;
    if (calls === 1) {
      opened.push("first");
      return await first.promise;
    }
    opened.push("second");
    return { id: "second", close: async () => {}, retryCleanup: async () => {} };
  });
  const stopFirst = owner.start((s) => {
    published.push(s.id);
  }, fail);
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  stopFirst();
  stopFirst();
  const stopSecond = owner.start((s) => {
    published.push(s.id);
  }, fail);
  first.resolve({
    id: "first",
    close: () => {
      firstCloses++;
      return closedFirst.promise;
    },
    retryCleanup: () => closedFirst.promise,
  });
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.deepEqual(opened, ["first"]);
  assert.deepEqual(published, []);
  closedFirst.resolve();
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.deepEqual(opened, ["first", "second"]);
  assert.deepEqual(published, ["second"]);
  assert.equal(firstCloses, 1);
  stopSecond();
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
});

void test("owner retains cleanup debt across unmount, blocks remount, and coalesces explicit retry", async () => {
  const { createDocumentSessionOwner } = await import("../composition/DocumentSessionOwner.ts");
  const recovery = Promise.withResolvers<void>();
  let opens = 0;
  let closes = 0;
  let retries = 0;
  const failures: unknown[] = [];
  const owner = createDocumentSessionOwner(async () => {
    opens++;
    const thisOpen = opens;
    return {
      close: async () => {
        closes++;
        if (thisOpen === 1) {
          throw new Error("TEST close debt");
        }
      },
      retryCleanup: async () => {
        retries++;
        await recovery.promise;
      },
    };
  });
  const stop = owner.start(
    () => {},
    (error) => {
      failures.push(error);
    },
  );
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  stop();
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.equal(owner.getSnapshot().status, "cleanup-required");
  const stopBlocked = owner.start(
    () => {
      assert.fail("must not publish while debt exists");
    },
    (error) => {
      failures.push(error);
    },
  );
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.equal(opens, 1);
  assert.equal(failures.length, 1);
  const firstRetry = owner.retryCleanup();
  assert.equal(owner.retryCleanup(), firstRetry);
  assert.equal(owner.getSnapshot().status, "recovering");
  recovery.resolve();
  assert.equal(await firstRetry, true);
  assert.equal(closes, 1);
  assert.equal(retries, 1);
  assert.deepEqual(owner.getSnapshot(), { status: "available", recoveryRevision: 1 });
  stopBlocked();
  const stopAfter = owner.start(() => {}, fail);
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.equal(opens, 2);
  stopAfter();
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.equal(closes, 2);
  assert.equal(owner.getSnapshot().status, "available");
});

void test("late startup cleanup debt remains recoverable without a mounted listener", async () => {
  const { createDocumentSessionOwner, DocumentSessionCleanupError } =
    await import("../composition/DocumentSessionOwner.ts");
  const opening = Promise.withResolvers<{
    close(): Promise<void>;
    retryCleanup(): Promise<void>;
  }>();
  let recovered = 0;
  const owner = createDocumentSessionOwner(() => opening.promise);
  const stop = owner.start(() => {
    assert.fail("must not publish");
  }, fail);
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  stop();
  opening.reject(
    new DocumentSessionCleanupError(new Error("TEST startup cleanup debt"), async () => {
      recovered++;
    }),
  );
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.equal(owner.getSnapshot().status, "cleanup-required");
  assert.deepEqual(owner.inspectCleanup(), {
    stage: "startup",
    original: "cleanup-incomplete",
    latest: "cleanup-incomplete",
    retryAttempts: 0,
  });
  assert.equal(await owner.retryCleanup(), true);
  assert.equal(recovered, 1);
  assert.equal(owner.getSnapshot().recoveryRevision, 1);
  assert.equal(owner.inspectCleanup(), undefined);
});

void test("a failed retry retains debt and a later explicit retry can release it", async () => {
  const { createDocumentSessionOwner } = await import("../composition/DocumentSessionOwner.ts");
  let closes = 0;
  const owner = createDocumentSessionOwner(async () => {
    const cleanup = async () => {
      closes++;
      if (closes === 1) {
        throw new Error("TEST original secret");
      }
      if (closes === 2) {
        throw new TypeError("TEST retry secret");
      }
    };
    return { close: cleanup, retryCleanup: cleanup };
  });
  const stop = owner.start(() => {}, fail);
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  stop();
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.deepEqual(owner.inspectCleanup(), {
    stage: "close",
    original: "error",
    latest: "error",
    retryAttempts: 0,
  });
  assert.equal(await owner.retryCleanup(), false);
  assert.equal(owner.getSnapshot().status, "cleanup-required");
  const diagnostic = owner.inspectCleanup();
  assert.deepEqual(diagnostic, {
    stage: "close",
    original: "error",
    latest: "type-error",
    retryAttempts: 1,
  });
  assert.equal(JSON.stringify(diagnostic).includes("secret"), false);
  assert.equal(await owner.retryCleanup(), true);
  assert.equal(owner.getSnapshot().status, "available");
  assert.equal(owner.inspectCleanup(), undefined);
  assert.equal(closes, 3);
});

void test("an opaque thrown cleanup value cannot discard the explicit retry handle", async () => {
  const { createDocumentSessionOwner } = await import("../composition/DocumentSessionOwner.ts");
  const opaque = new Proxy(new Error("TEST opaque"), {
    getPrototypeOf: () => {
      throw new Error("TEST opaque value");
    },
  });
  let retried = 0;
  const owner = createDocumentSessionOwner(async () => ({
    close: async () => {
      throw opaque;
    },
    retryCleanup: async () => {
      retried++;
    },
  }));
  const stop = owner.start(() => {}, fail);
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  stop();
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.deepEqual(owner.inspectCleanup(), {
    stage: "close",
    original: "non-error",
    latest: "non-error",
    retryAttempts: 0,
  });
  assert.equal(await owner.retryCleanup(), true);
  assert.equal(retried, 1);
  assert.equal(owner.inspectCleanup(), undefined);
});

void test("a ready session closes once and late ordinary startup failure is not published", async () => {
  const { createDocumentSessionOwner } = await import("../composition/DocumentSessionOwner.ts");
  const opening = Promise.withResolvers<{
    close(): Promise<void>;
    retryCleanup(): Promise<void>;
  }>();
  const failures: unknown[] = [];
  let calls = 0;
  let closes = 0;
  const owner = createDocumentSessionOwner(async () => {
    calls++;
    return calls === 1
      ? {
          close: async () => {
            closes++;
          },
          retryCleanup: async () => {},
        }
      : await opening.promise;
  });
  const stopReady = owner.start(
    () => {},
    (error) => {
      failures.push(error);
    },
  );
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  stopReady();
  stopReady();
  const stopFailed = owner.start(
    () => {
      assert.fail("must not publish");
    },
    (error) => {
      failures.push(error);
    },
  );
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  stopFailed();
  opening.reject(new Error("TEST late startup failure"));
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.equal(closes, 1);
  assert.deepEqual(failures, []);
  assert.equal(owner.inspectCleanup(), undefined);
});
