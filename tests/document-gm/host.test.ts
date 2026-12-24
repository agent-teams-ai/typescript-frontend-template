import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { repositoryRoot, runNode } from "../../scripts/command.ts";

await test("the actual Node Host restarts, updates persisted state and rejects a stale revision", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "starter-node-host-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "document.json");
  const cli = join(repositoryRoot, "packages/document-gm/dist/composition/cli.js");
  const first = await runNode([cli, "file", "0", "First process", path], root);
  const firstValue: unknown = JSON.parse(first.stdout);
  assert.deepEqual(firstValue, {
    status: "saved",
    document: { title: "First process", revision: 1 },
  });
  const second = await runNode([cli, "file", "1", "Second process", path], root);
  const secondValue: unknown = JSON.parse(second.stdout);
  assert.deepEqual(secondValue, {
    status: "saved",
    document: { title: "Second process", revision: 2 },
  });
  const stale = await runNode([cli, "file", "1", "Stale process", path], root, [2]);
  const staleValue: unknown = JSON.parse(stale.stdout);
  assert.deepEqual(staleValue, { status: "conflict", actualRevision: 2 });
  const persisted: unknown = JSON.parse(await readFile(path, "utf8"));
  assert.deepEqual(persisted, { title: "Second process", revision: 2 });
});
