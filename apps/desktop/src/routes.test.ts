import assert from "node:assert/strict";
import test from "node:test";
import { isLocalUrl, resolveRoute } from "./routes";

void test("only the local origin is allowed", () => {
  assert.equal(isLocalUrl("app://local/settings"), true);
  for (const url of ["https://local/", "app://remote/", "app://local:42/", "app://user@local/"]) {
    assert.equal(isLocalUrl(url), false);
  }
});

void test("only document routes without extensions qualify for fallback", () => {
  assert.deepEqual(resolveRoute("app://local/settings", true), {
    kind: "asset",
    relativePath: "settings",
    fallback: true,
  });
  assert.deepEqual(resolveRoute("app://local/missing.js", true), {
    kind: "asset",
    relativePath: "missing.js",
    fallback: false,
  });
  assert.deepEqual(resolveRoute("app://local/missing", false), {
    kind: "asset",
    relativePath: "missing",
    fallback: false,
  });
});

void test("reject encoded path separators and malformed paths", () => {
  assert.deepEqual(resolveRoute("app://local/%2e%2e%2fsecret", true), { kind: "reject" });
  assert.deepEqual(resolveRoute("app://local/%5csecret", true), { kind: "reject" });
  assert.deepEqual(resolveRoute("app://local/%zz", true), { kind: "reject" });
});
