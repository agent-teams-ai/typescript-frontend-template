import assert from "node:assert/strict";
import test from "node:test";
import { isSubmitKey } from "../src/components/SubmitInput/isSubmitKey.ts";

void test("Enter that confirms an IME composition is not a submit", () => {
  const enter = { key: "Enter", keyCode: 13, isComposing: false };
  assert.equal(isSubmitKey(enter), true);
  assert.equal(isSubmitKey({ ...enter, isComposing: true }), false);
  assert.equal(isSubmitKey({ ...enter, keyCode: 229 }), false, "WebKit composition commit");
  assert.equal(isSubmitKey({ ...enter, key: "a" }), false);
});
