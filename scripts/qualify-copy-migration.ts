import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import {
  applyCopyMigration,
  modularGuidance,
  predecessorGuidance,
  previewCopyMigration,
} from "./copy-migration.ts";

const argv = process.argv.slice(2);
if (argv[0] === "--") {
  argv.shift();
}
const [root, ...extra] = argv;
assert.ok(
  root !== undefined && isAbsolute(root) && extra.length === 0,
  "Usage: pnpm test:copy:migration /absolute/fresh-copy",
);
const guidancePath = join(root, "AGENTS.md");
const localFile = join(root, "local-screen.ts");
const identityPaths = [
  "product-identity.json",
  "packages/document-gm-contracts/src/features/document/contracts/identity.ts",
];
const identities = await Promise.all(identityPaths.map((path) => readFile(join(root, path))));
const fresh = await readFile(guidancePath, "utf8");
const at = fresh.indexOf(modularGuidance);
assert.ok(
  at >= 0 && fresh.lastIndexOf(modularGuidance) === at,
  "The fresh copy does not hold the recorded target passage exactly once.",
);
assert.ok(
  !fresh.includes(predecessorGuidance),
  "The fresh copy already holds the previous passage.",
);

// Simulate a copy that started from the previous starter and kept local files.
const previous = `${fresh.slice(0, at)}${predecessorGuidance}${fresh.slice(at + modularGuidance.length)}`;
await writeFile(guidancePath, previous, { mode: 0o644 });
await writeFile(localFile, "custom screen\n");

const ready = await previewCopyMigration(root);
assert.equal(ready.status, "ready");
assert.deepEqual(ready.conflicts, []);
const applied = await applyCopyMigration(root);
assert.equal(applied.outcome, "applied");
assert.equal(await readFile(guidancePath, "utf8"), fresh);
assert.equal(await readFile(localFile, "utf8"), "custom screen\n");
assert.equal((await applyCopyMigration(root)).outcome, "already-satisfied");
assert.equal((await previewCopyMigration(root)).status, "satisfied");

const reverted = await applyCopyMigration(root, "revert");
assert.equal(reverted.outcome, "applied");
assert.equal(await readFile(guidancePath, "utf8"), previous);
assert.equal(await readFile(localFile, "utf8"), "custom screen\n");
assert.equal((await applyCopyMigration(root)).outcome, "applied");
assert.equal(await readFile(guidancePath, "utf8"), fresh);

const edited = previous.replace("Module composition", "Local composition");
await writeFile(guidancePath, edited, { mode: 0o644 });
const conflict = await previewCopyMigration(root);
assert.deepEqual(conflict.conflicts, [{ path: "AGENTS.md", reason: "unrecognized-content" }]);
assert.equal((await applyCopyMigration(root)).outcome, "conflict");
assert.equal(await readFile(guidancePath, "utf8"), edited);
await writeFile(guidancePath, fresh, { mode: 0o644 });
assert.equal(await readFile(localFile, "utf8"), "custom screen\n");
for (const [index, path] of identityPaths.entries()) {
  assert.deepEqual(await readFile(join(root, path)), identities[index], `${path} changed`);
}

process.stdout.write(
  `${JSON.stringify({
    role: "copy-migration-qualification",
    copy: root,
    migration: ready.migration,
    planDigest: ready.planDigest,
  })}\n`,
);
