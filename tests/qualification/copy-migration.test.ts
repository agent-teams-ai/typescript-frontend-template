import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  applyCopyMigration,
  modularGuidance,
  predecessorGuidance,
  previewCopyMigration,
} from "../../scripts/copy-migration.ts";

const localBefore = "# Synthetic copy guidance\n\nLocal guidance before the passage stays.\n\n";

async function createSyntheticCopy(guidance: string, prefix = "copy-migration-") {
  const root = await mkdtemp(join(tmpdir(), prefix));
  await writeFile(
    join(root, "AGENTS.md"),
    `${localBefore}${guidance}\n\nLocal guidance after the passage stays.\n`,
    { mode: 0o644 },
  );
  await writeFile(join(root, "application-screen.ts"), "custom screen\n");
  return root;
}

async function assertLocalContent(root: string) {
  assert.equal(await readFile(join(root, "application-screen.ts"), "utf8"), "custom screen\n");
}

void test("a previous copy previews, applies once and then reports satisfied", async () => {
  const root = await createSyntheticCopy(predecessorGuidance);
  const path = join(root, "AGENTS.md");
  const original = await readFile(path, "utf8");

  const preview = await previewCopyMigration(root);
  assert.equal(preview.status, "ready");
  assert.deepEqual(preview.paths, ["AGENTS.md"]);
  assert.deepEqual(preview.conflicts, []);
  assert.match(preview.planDigest ?? "", /^sha256:[0-9a-f]{64}$/u);
  assert.equal(await readFile(path, "utf8"), original);

  if (process.platform === "win32") {
    await assert.rejects(
      applyCopyMigration(root),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "KNOWN_FILE_APPLY_UNSUPPORTED",
    );
    assert.equal(await readFile(path, "utf8"), original);
    await assertLocalContent(root);
    return;
  }

  const applied = await applyCopyMigration(root);
  assert.equal(applied.outcome, "applied");
  const updated = await readFile(path, "utf8");
  assert.match(updated, /ADR-0004/u);
  assert.match(updated, /Local guidance before the passage stays/u);
  assert.match(updated, /Local guidance after the passage stays/u);
  await assertLocalContent(root);

  assert.equal((await previewCopyMigration(root)).status, "satisfied");
  assert.equal((await applyCopyMigration(root)).outcome, "already-satisfied");
  assert.equal(await readFile(path, "utf8"), updated);
});

void test("an edited managed passage is a conflict and keeps local content", async () => {
  const edited = predecessorGuidance.replace("Module composition", "A local composition");
  const root = await createSyntheticCopy(edited);
  const path = join(root, "AGENTS.md");
  const original = await readFile(path, "utf8");

  const preview = await previewCopyMigration(root);
  assert.equal(preview.status, "conflict");
  assert.deepEqual(preview.conflicts, [{ path: "AGENTS.md", reason: "unrecognized-content" }]);
  assert.equal(preview.planDigest, undefined);

  const applied = await applyCopyMigration(root);
  assert.equal(applied.outcome, "conflict");
  assert.equal(await readFile(path, "utf8"), original);
  await assertLocalContent(root);
});

void test("a copy without the recorded passage or guidance file is a conflict", async () => {
  const root = await createSyntheticCopy("Unrelated product guidance.\n");
  assert.deepEqual((await previewCopyMigration(root)).conflicts, [
    { path: "AGENTS.md", reason: "unrecognized-content" },
  ]);

  const withoutFile = await mkdtemp(join(tmpdir(), "copy-migration-missing-"));
  assert.deepEqual((await previewCopyMigration(withoutFile)).conflicts, [
    { path: "AGENTS.md", reason: "missing-file" },
  ]);
});

void test("a copy keeps a byte order mark around the replaced passage", async () => {
  const root = await createSyntheticCopy("");
  const path = join(root, "AGENTS.md");
  await writeFile(path, Buffer.from(`\uFEFF${predecessorGuidance}\n`), { mode: 0o644 });
  const preview = await previewCopyMigration(root);
  assert.equal(preview.status, "ready");
  if (process.platform === "win32") {
    return;
  }
  assert.equal((await applyCopyMigration(root)).outcome, "applied");
  const updated = await readFile(path);
  assert.deepEqual(updated.subarray(0, 3), Buffer.from([0xef, 0xbb, 0xbf]));
  assert.match(updated.toString("utf8"), /ADR-0004/u);
});

void test(
  "reverting an applied passage restores the previous copy content",
  { skip: process.platform === "win32" },
  async () => {
    const root = await createSyntheticCopy(predecessorGuidance);
    const path = join(root, "AGENTS.md");
    const original = await readFile(path, "utf8");
    assert.equal((await applyCopyMigration(root)).outcome, "applied");
    const applied = await readFile(path, "utf8");
    assert.match(applied, /ADR-0004/u);

    assert.equal((await previewCopyMigration(root, "revert")).status, "ready");
    assert.equal((await applyCopyMigration(root, "revert")).outcome, "applied");
    assert.equal(await readFile(path, "utf8"), original);
    assert.equal((await previewCopyMigration(root, "revert")).status, "satisfied");
    assert.equal((await previewCopyMigration(root)).status, "ready");
    await assertLocalContent(root);
  },
);

void test("both recorded passages name their own accepted decision", () => {
  assert.equal(predecessorGuidance.split("ADR-0003").length, 2);
  assert.equal(predecessorGuidance.includes("ADR-0004"), false);
  assert.equal(modularGuidance.split("ADR-0004").length, 2);
  assert.equal(modularGuidance.includes("ADR-0003"), true);
});
