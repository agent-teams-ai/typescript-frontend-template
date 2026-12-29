import assert from "node:assert/strict";
import { test } from "node:test";
import { startDocumentSession } from "../composition/startDocumentSession.ts";

const fail = (error: unknown) => assert.fail(String(error));

void test("a late setup is closed once and never publishes after teardown", async () => {
  const pending = Promise.withResolvers<{ close(): Promise<void> }>();
  let closed = 0;
  let published = 0;
  const errors: unknown[] = [];
  const stop = startDocumentSession(
    () => pending.promise,
    () => published++,
    (error) => errors.push(error),
    (error) => errors.push(error),
  );
  stop();
  stop();
  pending.resolve({
    close: async () => {
      closed++;
    },
  });
  await pending.promise;
  await Promise.resolve();
  assert.equal(published, 0);
  assert.equal(closed, 1);
  assert.deepEqual(errors, []);
});

void test("a late first setup cannot overwrite the second mount", async () => {
  const first = Promise.withResolvers<{ id: string; close(): Promise<void> }>();
  const ready: string[] = [];
  const closed: string[] = [];
  const makeSession = (id: string) => ({
    id,
    close: async () => {
      closed.push(id);
    },
  });
  const stopFirst = startDocumentSession(
    () => first.promise,
    (value) => ready.push(value.id),
    fail,
    fail,
  );
  stopFirst();
  const stopSecond = startDocumentSession(
    async () => makeSession("second"),
    (value) => ready.push(value.id),
    fail,
    fail,
  );
  await Promise.resolve();
  first.resolve(makeSession("first"));
  await first.promise;
  await Promise.resolve();
  assert.deepEqual(ready, ["second"]);
  assert.deepEqual(closed, ["first"]);
  stopSecond();
  assert.deepEqual(closed, ["first", "second"]);
});

void test("a ready session closes once and setup failures are suppressed after teardown", async () => {
  const failed = Promise.withResolvers<{ close(): Promise<void> }>();
  const errors: unknown[] = [];
  let closed = 0;
  const stopReady = startDocumentSession(
    async () => ({
      close: async () => {
        closed++;
      },
    }),
    () => null,
    (error) => errors.push(error),
    (error) => errors.push(error),
  );
  await Promise.resolve();
  stopReady();
  stopReady();
  const stopFailed = startDocumentSession(
    () => failed.promise,
    () => null,
    (error) => errors.push(error),
    (error) => errors.push(error),
  );
  stopFailed();
  failed.reject(new Error("late setup failure"));
  await failed.promise.catch(() => null);
  assert.equal(closed, 1);
  assert.deepEqual(errors, []);
});

void test("cleanup failure is reported even when setup finishes after teardown", async () => {
  const pending = Promise.withResolvers<{ close(): Promise<void> }>();
  const cleanupFailure = new Error("close failed");
  const errors: unknown[] = [];
  const stop = startDocumentSession(
    () => pending.promise,
    () => assert.fail("late session must not publish"),
    (error) => errors.push(error),
    (error) => errors.push(error),
  );
  stop();
  pending.resolve({ close: () => Promise.reject(cleanupFailure) });
  await pending.promise;
  await Promise.resolve();
  assert.deepEqual(errors, [cleanupFailure]);
});
