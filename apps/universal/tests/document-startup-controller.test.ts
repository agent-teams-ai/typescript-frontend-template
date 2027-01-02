import assert from "node:assert/strict";
import { test } from "node:test";
import { createDocumentStartupController } from "../composition/DocumentStartupController.ts";

void test("unknown create never repeats until a successful explicit open", async () => {
  const calls: string[] = [];
  let recover = false;
  const controller = createDocumentStartupController(async (choice) => {
    calls.push(choice);
    if (!recover) {
      throw new Error("unknown outcome");
    }
    return "session";
  });
  await assert.rejects(controller.open("create"), /unknown outcome/u);
  assert.equal(controller.canCreate(), false);
  await assert.rejects(controller.open("create"), /requires recovery/u);
  assert.deepEqual(calls, ["create"]);
  await assert.rejects(controller.open("open"), /unknown outcome/u);
  assert.equal(controller.canCreate(), false);
  recover = true;
  assert.equal(await controller.open("open"), "session");
  assert.equal(controller.canCreate(), true);
});

void test("pending creation blocks a second attempt before the first settles", async () => {
  let finish!: (value: string) => void;
  const pending = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const controller = createDocumentStartupController(async () => await pending);
  const first = controller.open("create");
  assert.equal(controller.canCreate(), false);
  await assert.rejects(controller.open("create"), /requires recovery/u);
  finish("session");
  assert.equal(await first, "session");
});

void test("unknown open blocks create; only a confirmed missing journal permits explicit create", async () => {
  let missing = false;
  const marker = new Error("definite missing");
  const controller = createDocumentStartupController(
    async () => {
      throw missing ? marker : new Error("unknown");
    },
    (error) => error === marker,
  );
  await assert.rejects(controller.open("open"), /unknown/u);
  assert.equal(controller.canCreate(), false);
  await assert.rejects(controller.open("create"), /requires recovery/u);
  missing = true;
  await assert.rejects(controller.open("open"), /definite missing/u);
  assert.equal(controller.canCreate(), true);
});
