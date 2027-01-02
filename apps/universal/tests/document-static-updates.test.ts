import assert from "node:assert/strict";
import { test } from "node:test";
import { createDocumentApi } from "../composition/createDocumentApi.ts";

void test("static composition refuses replacement while Document remains usable", async () => {
  const session = await createDocumentApi();
  try {
    assert.equal(session.updates.mode, "disabled");
    assert.equal(session.updates.current(), "static");
    assert.deepEqual(session.updates.start("update"), {
      status: "refused",
      reason: "replacement-disabled",
    });
    assert.deepEqual(await session.document.read(), { status: "empty" });
    assert.deepEqual(await session.document.rename({ title: "Static", expectedRevision: 0 }), {
      status: "saved",
      document: { title: "Static", revision: 1 },
    });
    assert.deepEqual(session.updates.start("rollback"), {
      status: "refused",
      reason: "replacement-disabled",
    });
    assert.deepEqual(await session.document.read(), {
      status: "found",
      document: { title: "Static", revision: 1 },
    });
  } finally {
    await session.close();
  }
});
