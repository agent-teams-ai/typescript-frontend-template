import assert from "node:assert/strict";
import { test } from "node:test";
import { createLiveDocumentFacade } from "@starter/document-gm/live";
import type { DocumentOperation, DocumentOperationResult } from "@starter/document-gm/live";
import type { InvocationOutcome } from "live-module-updates";

void test("the facade captures and freezes a command before dispatch", async () => {
  const response = Promise.withResolvers<InvocationOutcome<DocumentOperationResult>>();
  let captured: DocumentOperation | undefined;
  const facade = createLiveDocumentFacade({
    invoke: (operation) => {
      captured = operation;
      return response.promise;
    },
  });
  const command = { title: "Before", expectedRevision: 0 };
  const pending = facade.rename(command);
  command.title = "After";
  assert.deepEqual(captured, {
    kind: "rename",
    command: { title: "Before", expectedRevision: 0 },
  });
  assert.ok(Object.isFrozen(captured));
  assert.ok(Object.isFrozen(captured.command));
  response.resolve({
    status: "returned",
    generationId: "a",
    value: {
      kind: "rename",
      result: { status: "saved", document: { title: "Before", revision: 1 } },
    },
  });
  const result = await pending;
  assert.deepEqual(result, { status: "saved", document: { title: "Before", revision: 1 } });
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.document));
});

void test("pre-entry refusal and post-entry failure remain distinct without retry", async () => {
  let calls = 0;
  const cause = new Error("reply lost");
  const facade = createLiveDocumentFacade({
    invoke: async () => {
      calls++;
      if (calls === 1) {
        return { status: "refused", reason: "admission-closed" };
      }
      if (calls === 2) {
        return { status: "failed", generationId: "a", cause };
      }
      return { status: "refused", reason: "authority-unavailable", cause };
    },
  });
  await assert.rejects(facade.rename({ title: "First", expectedRevision: 0 }), {
    code: "document.live.invocation",
    failure: { kind: "refused", reason: "admission-closed" },
  });
  await assert.rejects(facade.rename({ title: "Second", expectedRevision: 0 }), {
    code: "document.live.invocation",
    failure: { kind: "failed", generationId: "a", cause },
  });
  await assert.rejects(facade.read(), {
    code: "document.live.invocation",
    failure: { kind: "refused", reason: "authority-unavailable", cause },
    cause,
  });
  assert.equal(calls, 3);
});

void test("a mismatched operation result is a protocol failure", async () => {
  const facade = createLiveDocumentFacade({
    invoke: async () => ({
      status: "returned",
      generationId: "a",
      value: { kind: "read", result: { status: "empty" } },
    }),
  });
  await assert.rejects(facade.rename({ title: "Title", expectedRevision: 0 }), {
    code: "document.live.invocation",
    failure: { kind: "protocol", expected: "rename", received: "read" },
  });
});

void test("a provider's typed pre-entry refusal passes through the live facade", async () => {
  const facade = createLiveDocumentFacade({
    invoke: async () => ({
      status: "returned",
      generationId: "a",
      value: { kind: "rename", result: { status: "refused", reason: "write-in-progress" } },
    }),
  });
  assert.deepEqual(await facade.rename({ title: "Draft", expectedRevision: 0 }), {
    status: "refused",
    reason: "write-in-progress",
  });
});
