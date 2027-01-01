import assert from "node:assert/strict";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  createCopyDestination,
  createTemporaryCopyDestination,
  finishCopyDestination,
  inspectCopyReceipt,
} from "../../scripts/copy-receipt.ts";
import { runNode } from "../../scripts/command.ts";
import {
  cleanup,
  firstId,
  receiptDirectory,
  secondId,
  syntheticRoot,
} from "../support/copy-receipt-fixture.ts";

await test("existing destinations and receipt filename collisions fail without overwriting", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-collision-"));
  try {
    const { root, writer } = await syntheticRoot(parent, "copy");
    const existing = await readFile(join(root, "package.json"));
    await assert.rejects(createCopyDestination(root), { code: "EEXIST" });
    assert.deepEqual(await readFile(join(root, "package.json")), existing);
    await mkdir(join(root, receiptDirectory));
    const marker = join(root, receiptDirectory, `copy-${firstId}.json`);
    await writeFile(marker, "existing user data\n");
    await assert.rejects(writer.record(firstId), { code: "EEXIST" });
    assert.equal(await readFile(marker, "utf8"), "existing user data\n");
    await assert.rejects(writer.record(secondId), /already attempted/u);
  } finally {
    await cleanup(parent);
  }
});

for (const mode of ["observe-error", "zero-inode"] as const) {
  await test(`a ${mode} after mkdir leaves the unowned destination intact`, async () => {
    const parent = await mkdtemp(join(tmpdir(), `copy-receipt-create-${mode}-`));
    try {
      const root = join(parent, "created-but-unbound");
      const moduleUrl = new URL("../../scripts/copy-receipt.ts", import.meta.url).href;
      const script = `
        import assert from "node:assert/strict";
        import { mock } from "node:test";
        import * as fs from "node:fs/promises";
        const nativeLstat = fs.lstat;
        const root = ${JSON.stringify(root)};
        const mode = ${JSON.stringify(mode)};
        mock.module("node:fs/promises", { namedExports: {
          mkdir: fs.mkdir, mkdtemp: fs.mkdtemp, open: fs.open, readdir: fs.readdir, rm: fs.rm,
          lstat: async (path, options) => {
            if (path !== root) return nativeLstat(path, options);
            if (mode === "observe-error") throw Object.assign(new Error("synthetic identity observation failure"), {code: "EACCES"});
            return { isDirectory: () => true, isSymbolicLink: () => false, ino: 0n };
          }
        } });
        const { createCopyDestination, finishCopyDestination } = await import(${JSON.stringify(moduleUrl)});
        let ownedCopy;
        try {
          await assert.rejects(async () => { ownedCopy = await createCopyDestination(root); },
            mode === "observe-error" ? /synthetic identity observation failure/u : /no stable identity/u);
        } finally {
          assert.equal(await finishCopyDestination(ownedCopy, true), "not-created");
        }
        assert.equal((await nativeLstat(root)).isDirectory(), true);
      `;
      await runNode(
        ["--experimental-test-module-mocks", "--input-type=module", "--eval", script],
        parent,
      );
      assert.ok((await lstat(root)).isDirectory());
      await assert.rejects(lstat(join(root, receiptDirectory)), { code: "ENOENT" });
    } finally {
      await cleanup(parent);
    }
  });
}

await test("copy failure and cleanup failure both survive the orchestration finally", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-cleanup-error-"));
  try {
    const root = join(parent, "copy");
    const moduleUrl = new URL("../../scripts/copy-receipt.ts", import.meta.url).href;
    const script = `
      import assert from "node:assert/strict";
      import { mock } from "node:test";
      import * as fs from "node:fs/promises";
      const nativeLstat = fs.lstat;
      const root = ${JSON.stringify(root)};
      const cleanupError = new Error("synthetic cleanup failure");
      mock.module("node:fs/promises", { namedExports: {
        lstat: fs.lstat, mkdir: fs.mkdir, mkdtemp: fs.mkdtemp, open: fs.open, readdir: fs.readdir,
        rm: async () => { throw cleanupError; }
      } });
      const { createCopyDestination, finishCopyDestination } = await import(${JSON.stringify(moduleUrl)});
      const primary = new Error("synthetic copy failure");
      let ownedCopy;
      let failure;
      let observed;
      try {
        try {
          ownedCopy = await createCopyDestination(root);
          await fs.writeFile(root + "/protected.txt", "must survive\\n");
          throw primary;
        } catch (error) {
          failure = { cause: error };
          throw error;
        } finally {
          await finishCopyDestination(ownedCopy, true, failure);
        }
      } catch (error) {
        observed = error;
      }
      assert.ok(observed instanceof AggregateError);
      assert.equal(observed.cause, cleanupError);
      assert.deepEqual(observed.errors, [primary, cleanupError]);
      assert.equal((await nativeLstat(root)).isDirectory(), true);
      assert.equal(await fs.readFile(root + "/protected.txt", "utf8"), "must survive\\n");
    `;
    await runNode(
      ["--experimental-test-module-mocks", "--input-type=module", "--eval", script],
      parent,
    );
    assert.equal(await readFile(join(root, "protected.txt"), "utf8"), "must survive\n");
  } finally {
    await cleanup(parent);
  }
});

await test("the copy finalizer preserves both paths when a fresh root was replaced", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-root-"));
  try {
    const { root, writer } = await syntheticRoot(parent, "copy");
    const saved = join(parent, "saved-original");
    await rename(root, saved);
    await mkdir(root);
    await writeFile(join(root, "package.json"), "replacement product\n");
    try {
      await assert.rejects(writer.record(firstId), /copy root was replaced/u);
    } finally {
      assert.equal(await finishCopyDestination(writer, true), "preserved");
    }
    assert.equal(await readFile(join(root, "package.json"), "utf8"), "replacement product\n");
    await assert.rejects(lstat(join(root, receiptDirectory)), { code: "ENOENT" });
    assert.equal(await readFile(join(saved, "AGENTS.md"), "utf8"), "synthetic instructions\n");
  } finally {
    await cleanup(parent);
  }
});

await test("once root custody was lost, restoring its pathname does not authorize cleanup", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-restored-"));
  try {
    const { root, writer } = await syntheticRoot(parent, "copy");
    const saved = join(parent, "saved-original");
    const replacement = join(parent, "saved-replacement");
    await rename(root, saved);
    await mkdir(root);
    await writeFile(join(root, "marker.txt"), "replacement remains\n");
    try {
      await assert.rejects(writer.record(firstId), /copy root was replaced/u);
      await rename(root, replacement);
      await rename(saved, root);
    } finally {
      assert.equal(await finishCopyDestination(writer, true), "preserved");
    }
    assert.equal(await readFile(join(root, "AGENTS.md"), "utf8"), "synthetic instructions\n");
    assert.equal(await readFile(join(replacement, "marker.txt"), "utf8"), "replacement remains\n");
  } finally {
    await cleanup(parent);
  }
});

await test("the finalizer does not report a replaced root as a retained copy", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-retention-"));
  try {
    const { root, writer } = await syntheticRoot(parent, "copy");
    const saved = join(parent, "saved-original");
    await rename(root, saved);
    await mkdir(root);
    await writeFile(join(root, "marker.txt"), "replacement remains\n");
    assert.equal(await finishCopyDestination(writer, false), "preserved");
    assert.equal(await readFile(join(saved, "AGENTS.md"), "utf8"), "synthetic instructions\n");
    assert.equal(await readFile(join(root, "marker.txt"), "utf8"), "replacement remains\n");
  } finally {
    await cleanup(parent);
  }
});

await test("temporary copy finalization also preserves a replaced root", async () => {
  const parent = await mkdtemp(join(tmpdir(), "copy-receipt-temp-"));
  try {
    const writer = await createTemporaryCopyDestination(join(parent, "generated-"));
    const saved = join(parent, "saved-original");
    await writeFile(join(writer.root, "original.txt"), "original remains\n");
    await rename(writer.root, saved);
    await mkdir(writer.root);
    await writeFile(join(writer.root, "replacement.txt"), "replacement remains\n");
    try {
      throw new Error("synthetic operation failure");
    } catch (error: unknown) {
      assert.match(String(error), /synthetic operation failure/u);
    } finally {
      assert.equal(await finishCopyDestination(writer, true), "preserved");
    }
    assert.equal(await readFile(join(saved, "original.txt"), "utf8"), "original remains\n");
    assert.equal(
      await readFile(join(writer.root, "replacement.txt"), "utf8"),
      "replacement remains\n",
    );
  } finally {
    await cleanup(parent);
  }
});

await test(
  "link escapes are refused without reading the target",
  { skip: process.platform === "win32" },
  async () => {
    const parent = await mkdtemp(join(tmpdir(), "copy-receipt-links-"));
    try {
      const { root, writer } = await syntheticRoot(parent, "copy");
      const external = join(parent, "external");
      await mkdir(external);
      const protectedFile = join(external, "private.txt");
      await writeFile(protectedFile, "do not read or change\n");
      await symlink(protectedFile, join(root, "pnpm-lock.yaml"));
      await assert.rejects(writer.record(firstId), /refuses a symlink/u);
      assert.equal(await readFile(protectedFile, "utf8"), "do not read or change\n");
      await assert.rejects(lstat(join(root, receiptDirectory)), { code: "ENOENT" });
      const { root: second, writer: secondWriter } = await syntheticRoot(parent, "other");
      await symlink(external, join(second, receiptDirectory));
      await assert.rejects(secondWriter.record(firstId), /directory must be ordinary/u);
      assert.deepEqual(await readdir(external), ["private.txt"]);
      const { root: third, writer: thirdWriter } = await syntheticRoot(parent, "private-input");
      await symlink(join(external, "not-present"), join(third, ".env"));
      await thirdWriter.record(firstId);
      assert.deepEqual(await inspectCopyReceipt(third), {
        status: "matches",
        sourceRevision: "unknown",
      });
      await assert.rejects(lstat(join(external, "not-present")), { code: "ENOENT" });
    } finally {
      await cleanup(parent);
    }
  },
);
