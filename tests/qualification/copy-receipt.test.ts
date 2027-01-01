import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createCopyDestination, inspectCopyReceipt } from "../../scripts/copy-receipt.ts";
import { prepareConsumerCopy } from "../../scripts/copy-consumer.ts";
import { runGit, runNode } from "../../scripts/command.ts";
import {
  cleanup,
  firstId,
  receiptDirectory,
  secondId,
  syntheticRoot,
} from "../support/copy-receipt-fixture.ts";

await test("a qualified copy receives a versioned, non-authoritative snapshot of fixed files", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-"));
  try {
    const { root, writer } = await syntheticRoot(parent, "copy");
    await writeFile(join(root, "user-secret.txt"), "synthetic private content\n");
    const relative = await writer.record(firstId);
    assert.equal(relative, `${receiptDirectory}/copy-${firstId}.json`);
    const receiptBytes = await readFile(join(root, relative), "utf8");
    const receipt = JSON.parse(receiptBytes) as Record<string, unknown>;
    assert.deepEqual(Object.keys(receipt).toSorted(), [
      "digest",
      "kind",
      "schemaVersion",
      "scope",
      "sourceRevision",
    ]);
    assert.equal(receipt.schemaVersion, 1);
    assert.equal(receipt.kind, "local-copy-snapshot");
    assert.equal(receipt.scope, "starter-managed-files-v1");
    assert.match(String(receipt.digest), /^sha256:[0-9a-f]{64}$/u);
    assert.equal(receipt.sourceRevision, "unknown");
    assert.doesNotMatch(receiptBytes, /synthetic|user-secret|product-identity|\/copy/u);
    assert.deepEqual(await inspectCopyReceipt(root), {
      status: "matches",
      sourceRevision: "unknown",
    });
    await writeFile(join(root, "user-secret.txt"), "changed but excluded\n");
    await writeFile(join(root, "product-identity.json"), '{"id":"changed"}\n');
    assert.deepEqual(await inspectCopyReceipt(root), {
      status: "matches",
      sourceRevision: "unknown",
    });
    await writeFile(join(root, "AGENTS.md"), "changed owned input\n");
    assert.deepEqual(await inspectCopyReceipt(root), {
      status: "changed",
      sourceRevision: "unknown",
    });
    assert.equal(await readFile(join(root, relative), "utf8"), receiptBytes);
  } finally {
    await cleanup(parent);
  }
});

await test("old copies report unknown and inspection does not create files", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-old-"));
  try {
    const { root } = await syntheticRoot(parent, "old");
    const before = await readdir(root);
    assert.deepEqual(await inspectCopyReceipt(root), { status: "unknown", reason: "no-receipt" });
    assert.deepEqual(await inspectCopyReceipt(root, firstId), {
      status: "unknown",
      reason: "no-receipt",
    });
    await assert.rejects(
      inspectCopyReceipt(root, "../../elsewhere"),
      /Invalid copy receipt identity/u,
    );
    await assert.rejects(inspectCopyReceipt(join(parent, "does-not-exist")), { code: "ENOENT" });
    assert.deepEqual(await readdir(root), before);
    await assert.rejects(lstat(join(root, receiptDirectory)), { code: "ENOENT" });
  } finally {
    await cleanup(parent);
  }
});

await test("a previously absent selected file is reported as changed", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-absent-"));
  try {
    const { root, writer } = await syntheticRoot(parent, "copy");
    await writer.record(firstId);
    await writeFile(join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    assert.deepEqual(await inspectCopyReceipt(root), {
      status: "changed",
      sourceRevision: "unknown",
    });
    assert.equal(await readFile(join(root, "pnpm-lock.yaml"), "utf8"), "lockfileVersion: '9.0'\n");
  } finally {
    await cleanup(parent);
  }
});

await test("the read-only inspection command returns distinct statuses and exit codes", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-cli-"));
  try {
    const { root, writer } = await syntheticRoot(parent, "copy");
    const script = fileURLToPath(new URL("../../scripts/inspect-copy-receipt.ts", import.meta.url));
    const unknown = await runNode([script, "--", root], root, [2]);
    assert.deepEqual(JSON.parse(unknown.stdout) as unknown, {
      status: "unknown",
      reason: "no-receipt",
    });
    await writer.record(firstId);
    const match = await runNode([script, root, firstId], root);
    assert.deepEqual(JSON.parse(match.stdout) as unknown, {
      status: "matches",
      sourceRevision: "unknown",
    });
    await writeFile(join(root, "AGENTS.md"), "changed after creation\n");
    const changed = await runNode([script, root, firstId], root, [3]);
    assert.deepEqual(JSON.parse(changed.stdout) as unknown, {
      status: "changed",
      sourceRevision: "unknown",
    });
  } finally {
    await cleanup(parent);
  }
});

await test("Git selection captures the actual dirty copy without claiming a source commit", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-git-"));
  try {
    const { root: source } = await syntheticRoot(parent, "source");
    await runGit(["init"], source);
    await runGit(["add", "--", "."], source);
    const index = await readFile(join(source, ".git/index"));
    const dirty = '{"name":"@synthetic/dirty-worktree"}\n';
    await writeFile(join(source, "package.json"), dirty);
    const selection = await prepareConsumerCopy(true, source);
    const first = join(parent, "first");
    const second = join(parent, "second");
    const firstWriter = await createCopyDestination(first);
    const secondWriter = await createCopyDestination(second);
    await selection.copy(first);
    await selection.copy(second);
    const firstReceipt = await firstWriter.record(firstId);
    const secondReceipt = await secondWriter.record(secondId);
    const a = JSON.parse(await readFile(join(first, firstReceipt), "utf8")) as Record<
      string,
      unknown
    >;
    const b = JSON.parse(await readFile(join(second, secondReceipt), "utf8")) as Record<
      string,
      unknown
    >;
    assert.equal(a.sourceRevision, "unknown");
    assert.equal(a.digest, b.digest);
    assert.equal(await readFile(join(first, "package.json"), "utf8"), dirty);
    assert.equal(await readFile(join(source, "package.json"), "utf8"), dirty);
    assert.deepEqual(await readFile(join(source, ".git/index")), index);
    await assert.rejects(lstat(join(source, receiptDirectory)), { code: "ENOENT" });
    await assert.rejects(lstat(join(first, ".git")), { code: "ENOENT" });
  } finally {
    await cleanup(parent);
  }
});

await test("copy-of-copy keeps prior receipts; selecting a receipt is explicit", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-chain-"));
  try {
    const { root: source, writer: firstWriter } = await syntheticRoot(parent, "source");
    const first = await firstWriter.record(firstId);
    const sourceBytes = await readFile(join(source, first));
    const target = join(parent, "copy");
    const secondWriter = await createCopyDestination(target);
    await (await prepareConsumerCopy(true, source)).copy(target);
    await writeFile(join(target, "package.json"), '{"name":"@synthetic/other"}\n');
    const second = await secondWriter.record(secondId);
    assert.deepEqual(await readFile(join(source, first)), sourceBytes);
    assert.deepEqual(await readFile(join(target, first)), sourceBytes);
    assert.deepEqual(await inspectCopyReceipt(target), {
      status: "ambiguous",
      reason: "multiple-receipts",
    });
    assert.deepEqual(await inspectCopyReceipt(target, firstId), {
      status: "changed",
      sourceRevision: "unknown",
    });
    assert.deepEqual(await inspectCopyReceipt(target, secondId), {
      status: "matches",
      sourceRevision: "unknown",
    });
    const bytes = await readFile(join(target, second));
    await assert.rejects(secondWriter.record(secondId), /already attempted/u);
    assert.deepEqual(await readFile(join(target, second)), bytes);
  } finally {
    await cleanup(parent);
  }
});

for (const mode of ["tracked", "tracked-ignored", "ignored", "untracked"] as const) {
  await test(`Git copy handles ${mode} earlier receipts according to its selection`, async () => {
    const parent = await mkdtemp(join(tmpdir(), `copy-receipt-git-${mode}-`));
    try {
      const { root: source, writer } = await syntheticRoot(parent, "source");
      await writeFile(
        join(source, ".gitignore"),
        mode === "ignored" ? ".template-copy-receipts/\n" : "",
      );
      await runGit(["init"], source);
      if (mode === "untracked") {
        await runGit(["add", "--", "."], source);
      }
      const previous = await writer.record(firstId);
      const bytes = await readFile(join(source, previous));
      if (mode !== "untracked") {
        await runGit(["add", "--", "."], source);
      }
      if (mode === "tracked-ignored") {
        await writeFile(join(source, ".gitignore"), ".template-copy-receipts/\n");
        await runGit(["add", "--", ".gitignore"], source);
      }
      if (mode === "untracked") {
        await assert.rejects(prepareConsumerCopy(true, source), /no nonignored untracked files/u);
      } else {
        const selection = await prepareConsumerCopy(true, source);
        assert.equal(selection.includes(previous), mode !== "ignored");
        const destination = join(parent, "copy");
        const targetWriter = await createCopyDestination(destination);
        await selection.copy(destination);
        if (mode !== "ignored") {
          assert.deepEqual(await readFile(join(destination, previous)), bytes);
        } else {
          await assert.rejects(lstat(join(destination, previous)), { code: "ENOENT" });
        }
        await targetWriter.record(secondId);
        assert.equal(
          (await inspectCopyReceipt(destination)).status,
          mode === "ignored" ? "matches" : "ambiguous",
        );
      }
      assert.deepEqual(await readFile(join(source, previous)), bytes);
    } finally {
      await cleanup(parent);
    }
  });
}

await test("invalid or unsupported receipts cannot be treated as a snapshot match", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-invalid-"));
  try {
    const { root } = await syntheticRoot(parent, "copy");
    await mkdir(join(root, receiptDirectory));
    const marker = join(root, receiptDirectory, `copy-${firstId}.json`);
    await writeFile(marker, '{"schemaVersion":2}\n');
    assert.deepEqual(await inspectCopyReceipt(root), {
      status: "unknown",
      reason: "invalid-receipt",
    });
    await writeFile(marker, "not-json\n");
    assert.deepEqual(await inspectCopyReceipt(root), {
      status: "unknown",
      reason: "invalid-receipt",
    });
    await assert.rejects(
      inspectCopyReceipt(root, "../../elsewhere"),
      /Invalid copy receipt identity/u,
    );
    assert.equal(await readFile(marker, "utf8"), "not-json\n");
  } finally {
    await cleanup(parent);
  }
});

await test("a copy with missing mandatory inputs cannot receive a receipt", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-missing-"));
  try {
    const root = join(parent, "copy");
    const writer = await createCopyDestination(root);
    await writeFile(join(root, "pnpm-workspace.yaml"), "packages: []\n");
    await assert.rejects(writer.record(firstId), /requires package\.json/u);
    await assert.rejects(lstat(join(root, receiptDirectory)), { code: "ENOENT" });
    assert.equal(await readFile(join(root, "pnpm-workspace.yaml"), "utf8"), "packages: []\n");
  } finally {
    await cleanup(parent);
  }
});
