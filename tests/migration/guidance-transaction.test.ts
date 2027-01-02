import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  applyKnownFileTransaction,
  inspectKnownFileTransactionBarrier,
  recoverKnownFileTransaction,
} from "@agent-teams/repository-mutation";
import { applyKnownFileTransaction as applyWithFaults } from "@agent-teams/repository-mutation/qualification";
import { compileGuidanceFixture } from "../../scripts/migration-fixture.ts";

// The managed passage is from the previous starter. Surrounding content and
// all files are synthetic; this is not a product migration qualification.
const previous = `# Synthetic local guidance
Local project instructions remain unchanged.

The stack and the scope of this template are decided in
[ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md). Module composition,
live updates and plugins are not part of it: do not add them back, use the backend
template as their example. The same decision records the restart fallback to the
[live-update-first rule](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#live-update-first-start-here).

More local guidance must also remain intact.
`;

async function createSyntheticCopy() {
  const root = await mkdtemp(join(tmpdir(), "frontend-migration-fixture-"));
  await mkdir(join(root, "application"));
  await writeFile(join(root, "AGENTS.md"), previous, { mode: 0o644 });
  await writeFile(join(root, "application", "screen.ts"), "custom screen\n");
  await writeFile(join(root, "application", "branding.json"), '{"name":"Synthetic"}\n');
  await writeFile(join(root, "application", "revision.json"), '{"revision":42}\n');
  return root;
}

async function assertLocalContent(root: string) {
  assert.equal(await readFile(join(root, "application", "screen.ts"), "utf8"), "custom screen\n");
  assert.equal(
    await readFile(join(root, "application", "branding.json"), "utf8"),
    '{"name":"Synthetic"}\n',
  );
  assert.equal(
    await readFile(join(root, "application", "revision.json"), "utf8"),
    '{"revision":42}\n',
  );
}

void test("synthetic guidance migration previews exact content, applies once and preserves local files", async () => {
  const root = await createSyntheticCopy();
  const original = await readFile(join(root, "AGENTS.md"));
  const plan = compileGuidanceFixture(original, 0o644);
  assert.ok(plan);
  assert.deepEqual(
    plan.operations.map((operation) => operation.path),
    ["AGENTS.md"],
  );
  assert.equal(await readFile(join(root, "AGENTS.md"), "utf8"), previous);
  if (process.platform === "win32") {
    await assert.rejects(
      applyKnownFileTransaction({ consumerRoot: root, plan }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "KNOWN_FILE_APPLY_UNSUPPORTED",
    );
    assert.equal(await readFile(join(root, "AGENTS.md"), "utf8"), previous);
    await assertLocalContent(root);
    return;
  }
  assert.equal((await applyKnownFileTransaction({ consumerRoot: root, plan })).outcome, "applied");
  const updated = await readFile(join(root, "AGENTS.md"));
  assert.match(updated.toString("utf8"), /ADR-0004/u);
  assert.match(updated.toString("utf8"), /Local project instructions remain unchanged/u);
  assert.match(updated.toString("utf8"), /More local guidance must also remain intact/u);
  assert.equal(compileGuidanceFixture(updated, 0o644), null);
  assert.equal(
    (await applyKnownFileTransaction({ consumerRoot: root, plan })).outcome,
    "already-satisfied",
  );
  await assertLocalContent(root);
});

void test("preview preserves a BOM and local content around the managed passage", () => {
  const source = Buffer.from(`\uFEFF${previous}`);
  const plan = compileGuidanceFixture(source, 0o644);
  assert.ok(plan);
  const updated = Buffer.from(plan.operations[0]!.postimage.contentBase64, "base64");
  assert.deepEqual(updated.subarray(0, 3), Buffer.from([0xef, 0xbb, 0xbf]));
  assert.match(updated.toString("utf8"), /Local project instructions remain unchanged/u);
});

void test(
  "a change after preview is a conflict and is preserved",
  { skip: process.platform === "win32" },
  async () => {
    const root = await createSyntheticCopy();
    const path = join(root, "AGENTS.md");
    const plan = compileGuidanceFixture(await readFile(path), 0o644);
    assert.ok(plan);
    const edited = `${previous}\nA local edit after preview.\n`;
    await writeFile(path, edited);
    await assert.rejects(
      applyKnownFileTransaction({ consumerRoot: root, plan }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "KNOWN_FILE_CAS_MISMATCH",
    );
    assert.equal(await readFile(path, "utf8"), edited);
    await assertLocalContent(root);
  },
);

void test("an edited managed passage is refused before a plan exists", async () => {
  const root = await createSyntheticCopy();
  const path = join(root, "AGENTS.md");
  const edited = previous.replace("records the restart fallback", "records a custom fallback");
  assert.notEqual(edited, previous);
  await writeFile(path, edited);
  assert.throws(
    () => compileGuidanceFixture(Buffer.from(edited), 0o644),
    /does not match exactly once/u,
  );
  assert.equal(await readFile(path, "utf8"), edited);
  await assertLocalContent(root);
});

void test(
  "an interrupted apply rolls back its published file through the shared recovery API",
  { skip: process.platform === "win32" },
  async () => {
    const root = await createSyntheticCopy();
    const path = join(root, "AGENTS.md");
    const plan = compileGuidanceFixture(await readFile(path), 0o644);
    assert.ok(plan);
    await assert.rejects(
      applyWithFaults({
        consumerRoot: root,
        plan,
        faultInjector: ({ phase }) => {
          if (phase === "after-operation-published") {
            throw new Error("synthetic interruption after publication");
          }
        },
      }),
    );
    assert.match(await readFile(path, "utf8"), /ADR-0004/u);
    assert.equal(
      (await inspectKnownFileTransactionBarrier({ consumerRoot: root })).state,
      "recovery-required",
    );
    assert.equal(
      (await recoverKnownFileTransaction({ consumerRoot: root })).outcome,
      "rolled-back",
    );
    assert.equal(await readFile(path, "utf8"), previous);
    assert.equal((await inspectKnownFileTransactionBarrier({ consumerRoot: root })).state, "idle");
    await assertLocalContent(root);
  },
);
