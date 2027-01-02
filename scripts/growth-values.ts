import assert from "node:assert/strict";

/** Validate the JSON and operation shapes used by the growth qualification. */
export function object(value: unknown): Record<string, unknown> {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value));
  return Object.fromEntries(Object.entries(value));
}

export function items(value: unknown): readonly unknown[] {
  assert.ok(Array.isArray(value));
  const result: readonly unknown[] = value;
  return result;
}

export function operationPaths(operations: readonly Record<string, unknown>[]): readonly string[] {
  return operations
    .map(({ path }) => {
      assert.ok(typeof path === "string");
      return path;
    })
    .toSorted();
}
