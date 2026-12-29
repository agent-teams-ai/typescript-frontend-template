import assert from "node:assert/strict";
import { test } from "node:test";
import { createDocumentLifetime } from "../../packages/document-gm/dist/composition/document-lifetime.js";

void test("scope aborts before draining and releases the provider after admitted work", async () => {
  const lifetime = createDocumentLifetime();
  const events: string[] = [];
  await lifetime.resources.setup({
    name: "provider",
    setup: () => "provider",
    cleanup: () => {
      events.push("release");
    },
  });
  lifetime.resources.signal.addEventListener("abort", () => events.push("abort"), { once: true });
  lifetime.registerDrain();
  const held = Promise.withResolvers<string>();
  const work = lifetime.invoke(() => held.promise);
  const closing = lifetime.close();
  assert.deepEqual(events, ["abort"]);
  await assert.rejects(
    lifetime.invoke(async () => "late"),
    { code: "document.session.closed" },
  );
  held.resolve("done");
  assert.equal(await work, "done");
  await closing;
  assert.deepEqual(events, ["abort", "release"]);
});

void test("a failed resource release can be retried without admitting new calls", async () => {
  const lifetime = createDocumentLifetime();
  let releases = 0;
  await lifetime.resources.setup({
    name: "provider",
    setup: () => "provider",
    cleanup: () => {
      releases++;
      if (releases === 1) {
        throw new Error("temporary failure");
      }
    },
  });
  lifetime.registerDrain();
  await assert.rejects(lifetime.close(), /cleanup did not complete/u);
  await assert.rejects(
    lifetime.invoke(async () => "late"),
    { code: "document.session.closed" },
  );
  await lifetime.close();
  await lifetime.close();
  assert.equal(releases, 2);
});

void test("reentrant close during abort observes the original close flight", async () => {
  const lifetime = createDocumentLifetime();
  lifetime.registerDrain();
  let nested: Promise<void> | undefined;
  lifetime.resources.signal.addEventListener(
    "abort",
    () => {
      nested = lifetime.close();
    },
    { once: true },
  );
  const first = lifetime.close();
  assert.equal(nested, first);
  await first;
});
