import assert from "node:assert/strict";
import { isAbsolute } from "node:path";
import { inspectCopyReceipt } from "./copy-receipt.ts";

const args = process.argv.slice(2);
if (args[0] === "--") {
  args.shift();
}
const [root, id, ...extra] = args;
assert.ok(
  root !== undefined && isAbsolute(root) && extra.length === 0,
  "Usage: pnpm template:copy:inspect /absolute/project [receipt-id]",
);
const result = await inspectCopyReceipt(root, id);
process.stdout.write(`${JSON.stringify(result)}\n`);
process.exitCode = result.status === "matches" ? 0 : result.status === "changed" ? 3 : 2;
