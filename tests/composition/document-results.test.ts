import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { operationResult, readResult, renameResult } from "@starter/document-gm/testing";

void test("invalid snapshots and rename results are refused with a coded error", () => {
  const invalid = [
    { status: "found", document: { title: { nested: "unsafe" }, revision: 1 } },
    { status: "found", document: { title: "Title", revision: 0 } },
    { status: "found", document: { title: "Title", revision: Number.MAX_SAFE_INTEGER + 1 } },
    { status: "found", document: { title: " Unnormalized ", revision: 1 } },
  ];
  for (const value of invalid) {
    assert.throws(() => readResult(value), { code: "document.result.invalid" });
  }
  assert.throws(() => renameResult({ status: "invalid", field: "unknown" }), {
    code: "document.result.invalid",
  });
  assert.throws(() => renameResult({ status: "conflict", actualRevision: -1 }), {
    code: "document.result.invalid",
  });
  assert.throws(() => operationResult({ kind: "unknown", result: null }), {
    code: "document.result.invalid",
  });
});

void test("plain records from another realm and harmless extra fields are accepted", () => {
  const foreign: unknown = runInNewContext(
    '({status: "found", document: {title: "Title", revision: 1}})',
  );
  assert.deepEqual(readResult(foreign), {
    status: "found",
    document: { title: "Title", revision: 1 },
  });
  let touched = false;
  const result = readResult({
    status: "empty",
    get metadata() {
      touched = true;
      return "unused";
    },
  });
  assert.deepEqual(result, { status: "empty" });
  assert.equal(touched, false);
});

void test("accessor properties are refused without executing them", () => {
  let invoked = false;
  const input = {
    status: "found",
    get document() {
      invoked = true;
      return { title: "Title", revision: 1 };
    },
  };
  assert.throws(() => readResult(input), { code: "document.result.invalid" });
  assert.equal(invoked, false);
});

void test("only declared write refusals cross the result boundary", () => {
  for (const reason of ["write-in-progress", "generation-unavailable"] as const) {
    const input = { status: "refused", reason };
    const result = renameResult(input);
    assert.deepEqual(result, input);
    assert.ok(Object.isFrozen(result));
  }
  assert.throws(() => renameResult({ status: "refused", reason: "other" }), {
    code: "document.result.invalid",
  });
});
