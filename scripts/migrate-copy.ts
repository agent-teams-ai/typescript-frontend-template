import assert from "node:assert/strict";
import { isAbsolute } from "node:path";
import { KnownFileTransactionError } from "@agent-teams/repository-mutation";
import { applyCopyMigration, previewCopyMigration } from "./copy-migration.ts";
import type { CopyMigrationDirection } from "./copy-migration.ts";

const args = process.argv.slice(2);
if (args[0] === "--") {
  args.shift();
}
const [root, flag, ...extra] = args;
assert.ok(
  root !== undefined &&
    isAbsolute(root) &&
    extra.length === 0 &&
    (flag === undefined || flag === "--apply" || flag === "--revert"),
  "Usage: pnpm template:migrate -- /absolute/project [--apply | --revert]",
);

if (flag === undefined) {
  const summary = await previewCopyMigration(root);
  process.stdout.write(`${JSON.stringify(summary)}\n`);
  process.exitCode = summary.status === "conflict" ? 3 : 0;
} else {
  const direction: CopyMigrationDirection = flag === "--revert" ? "revert" : "upgrade";
  try {
    const result = await applyCopyMigration(root, direction);
    process.stdout.write(`${JSON.stringify({ ...result.summary, outcome: result.outcome })}\n`);
    process.exitCode = result.outcome === "conflict" ? 3 : 0;
  } catch (error: unknown) {
    if (
      !(error instanceof KnownFileTransactionError) ||
      error.code !== "KNOWN_FILE_APPLY_UNSUPPORTED"
    ) {
      throw error;
    }
    process.stdout.write(`${JSON.stringify({ status: "unsupported", reason: error.code })}\n`);
    process.exitCode = 4;
  }
}
