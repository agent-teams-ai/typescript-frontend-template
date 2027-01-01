import assert from "node:assert/strict";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { docsInfoV2, docsInitApply, docsInitPlan } from "@agent-teams/docs-protocol";
import { repositoryRoot, runGit, runNode } from "../../scripts/command.ts";
import { prepareConsumerCopy } from "../../scripts/copy-consumer.ts";

async function copyRenameEntrypoint(root: string): Promise<void> {
  await mkdir(join(root, "scripts"));
  await cp(join(repositoryRoot, "product-identity.json"), join(root, "product-identity.json"));
  await cp(join(repositoryRoot, "toolchain.config.json"), join(root, "toolchain.config.json"));
  for (const path of [
    "scripts/renamed-consumer.ts",
    "scripts/managed-copy-source.ts",
    "scripts/copy-consumer.ts",
    "scripts/copy-receipt.ts",
    "scripts/document-copy-identity.ts",
    "scripts/command.ts",
  ]) {
    await cp(join(repositoryRoot, path), join(root, path));
  }
  await writeFile(
    join(root, "package.json"),
    '{"name":"template-rename-guard","private":true,"type":"module"}\n',
  );
  await symlink(join(repositoryRoot, "node_modules"), join(root, "node_modules"), "junction");
}

await test("managed Docs source refuses rename before filesystem mutation", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "starter-rename-guard-"));
  try {
    await copyRenameEntrypoint(root);
    await mkdir(join(root, "architecture/foundation"), { recursive: true });

    // Deliberately opaque control: this is not a native profile or admission receipt.
    const profile = join(root, "architecture/foundation/docs-consumer-integration.json");
    const profileBytes = "Managed identity rejecting control; never parse or rewrite.\n";
    const unrelated = join(root, "architecture/foundation/unselected-copy-control.json");
    const unrelatedBytes = '{"controlOnly":true,"source":"typescript-backend-template"}\n';
    await writeFile(profile, profileBytes);
    await writeFile(unrelated, unrelatedBytes);

    // Read-only execution distinguishes the intended refusal from an attempted
    // copy/mkdtemp failing later with ERR_ACCESS_DENIED.
    const result = await runNode(
      ["--permission", "--allow-fs-read=*", join(root, "scripts/renamed-consumer.ts")],
      root,
      [1],
    );
    assert.match(
      result.stderr,
      /Managed Docs source requires a valid schema-4 native integration profile before rename\./u,
    );
    assert.doesNotMatch(result.stderr, /ERR_ACCESS_DENIED/u);
    assert.equal(await readFile(profile, "utf8"), profileBytes);
    assert.equal(await readFile(unrelated, "utf8"), unrelatedBytes);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test("unreviewed portable Docs authority refuses rename before filesystem mutation", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "starter-portable-rename-guard-"));
  try {
    await copyRenameEntrypoint(root);
    const input = {
      consumerRoot: root,
      projectId: "portable-rename-guard",
      ownerId: "architecture",
    };
    const initial = await docsInitPlan(input);
    assert.equal(initial.writeState, "preview");
    assert.deepEqual(initial.issues, []);
    const applied = await docsInitApply({ ...input, expectedPlanDigest: initial.planDigest });
    assert.ok("receiptOutcome" in applied && applied.receiptOutcome === "applied");
    const info = await docsInfoV2({ consumerRoot: root, profilePath: "docs.config.yaml" });
    assert.equal(info.exitCode, 0);
    assert.equal(info.envelope.outcome, "success");
    assert.deepEqual(info.envelope.diagnostics, []);
    const baseline = await docsInitPlan(input);
    assert.equal(baseline.writeState, "current");
    assert.equal(baseline.files.length, 17);
    assert.ok(baseline.files.every((file) => file.writeState === "current"));
    assert.deepEqual(baseline.issues, []);
    const profile = join(root, ".docs-protocol/document-authoring.yaml");
    const originalProfile = await readFile(profile, "utf8");
    // A valid custom exclusion must not be silently discarded by fresh init.
    const profileBytes = originalProfile.replace(
      "excludedPrefixes: [.docs-protocol]",
      "excludedPrefixes: [.docs-protocol, docs/archive]",
    );
    assert.notEqual(profileBytes, originalProfile);
    await writeFile(profile, profileBytes);
    const index = join(root, "docs/decisions/README.md");
    const indexBytes = await readFile(index);

    const result = await runNode(
      ["--permission", "--allow-fs-read=*", join(root, "scripts/renamed-consumer.ts")],
      root,
      [1],
    );
    assert.match(result.stderr, /Portable Docs source contains unreviewed bootstrap changes\./u);
    assert.doesNotMatch(result.stderr, /ERR_ACCESS_DENIED/u);
    assert.equal(await readFile(profile, "utf8"), profileBytes);
    assert.deepEqual(await readFile(index), indexBytes);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test("every retained CLI destination refuses untracked inputs before writes", async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "starter-permanent-copy-guard-"));
  const source = join(root, "source");
  const destination = join(root, "destination");
  try {
    await mkdir(source);
    await copyRenameEntrypoint(source);
    const input = {
      consumerRoot: source,
      projectId: "portable-copy-guard",
      ownerId: "architecture",
    };
    const plan = await docsInitPlan(input);
    const applied = await docsInitApply({ ...input, expectedPlanDigest: plan.planDigest });
    assert.ok("receiptOutcome" in applied && applied.receiptOutcome === "applied");
    await writeFile(join(source, ".gitignore"), "node_modules\n");
    await runGit(["init"], source);
    await runGit(["add", "--", "."], source);
    await writeFile(join(source, "local-note.txt"), "inert untracked marker\n");
    const index = await readFile(join(source, ".git/index"));

    for (const flags of [["--persistent"], []]) {
      const result = await runNode(
        [
          "--permission",
          "--allow-fs-read=*",
          "--allow-child-process",
          join(source, "scripts/renamed-consumer.ts"),
          ...flags,
          destination,
          "portable-copy-guard",
          "@guard/",
        ],
        source,
        [1],
      );
      assert.match(result.stderr, /Permanent copies require no nonignored untracked files/u);
      assert.doesNotMatch(result.stderr, /ERR_ACCESS_DENIED/u);
      await assert.rejects(lstat(destination), { code: "ENOENT" });
      assert.deepEqual(await readFile(join(source, ".git/index")), index);
    }
    assert.equal(
      await readFile(join(source, "local-note.txt"), "utf8"),
      "inert untracked marker\n",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test("copy cancellation settles native work before owned cleanup and preserves signal status", async () => {
  const temporary = await mkdtemp(join(await realpath(tmpdir()), "starter-copy-cancellation-"));
  const source = join(temporary, "source");
  try {
    await (await prepareConsumerCopy()).copy(source);
    await runGit(["init"], source);
    await writeFile(join(source, ".git/info/exclude"), "node_modules\n");
    await runGit(["add", "--", "."], source);
    await symlink(join(repositoryRoot, "node_modules"), join(source, "node_modules"), "junction");
    const index = await readFile(join(source, ".git/index"));
    const manifest = await readFile(join(source, "package.json"));
    for (const [signal, status] of [
      ["SIGTERM", 143],
      ["SIGINT", 130],
    ] as const) {
      const destination = join(temporary, signal);
      const trace = join(temporary, `${signal}.settled`);
      const preload = join(temporary, `${signal}.mjs`);
      await writeFile(
        preload,
        `import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
const copy = fs.cp;
fs.cp = async (...args) => {
  if (args[1] !== ${JSON.stringify(destination)}) return copy(...args);
  const active = copy(...args);
  process.kill(process.pid, ${JSON.stringify(signal)});
  await active;
  assert.ok((await fs.lstat(${JSON.stringify(destination)})).isDirectory());
  await fs.writeFile(${JSON.stringify(trace)}, "Native copy settled before cleanup\\n");
};
syncBuiltinESMExports();
`,
      );
      const result = await runNode(
        [
          "--import",
          preload,
          join(source, "scripts/renamed-consumer.ts"),
          "--persistent",
          destination,
          "cancellation-control",
          "@cancel-control/",
        ],
        source,
        [status],
      );
      assert.equal(result.exitCode, status);
      assert.equal(await readFile(trace, "utf8"), "Native copy settled before cleanup\n");
      assert.doesNotMatch(result.stdout, /Portable project retained|installed consumers PASS/u);
      await assert.rejects(lstat(destination), { code: "ENOENT" });
      assert.deepEqual(await readFile(join(source, ".git/index")), index);
      assert.deepEqual(await readFile(join(source, "package.json")), manifest);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

await test("permanent CLI refuses linked rewrite and generated topology targets before writes", async () => {
  const temporary = await mkdtemp(join(await realpath(tmpdir()), "starter-linked-copy-guard-"));
  try {
    for (const variant of ["file", "parent", "topology"]) {
      const linkedParent = variant === "parent";
      const name = variant === "topology" ? "quality-source-topology.json" : "scaffolding.yaml";
      const root = join(temporary, variant);
      const source = join(root, "source");
      const external = join(root, "external");
      const destination = join(root, "destination");
      await mkdir(source, { recursive: true });
      await mkdir(external);
      await copyRenameEntrypoint(source);
      const input = {
        consumerRoot: source,
        projectId: "linked-copy-control",
        ownerId: "architecture",
      };
      const plan = await docsInitPlan(input);
      const applied = await docsInitApply({ ...input, expectedPlanDigest: plan.planDigest });
      assert.ok("receiptOutcome" in applied && applied.receiptOutcome === "applied");
      await mkdir(join(source, "architecture/foundation"), { recursive: true });
      for (const path of [
        "pnpm-workspace.yaml",
        "foundation.config.yaml",
        "architecture/package-catalog.yaml",
        "architecture/foundation/scaffolding.yaml",
        "architecture/foundation/source-dependencies.yaml",
        "architecture/foundation/dependency-declarations.yaml",
        "architecture/foundation/quality-source-topology.json",
      ]) {
        await cp(join(repositoryRoot, path), join(source, path));
      }
      const marker = "projectId: external-marker\n";
      await writeFile(join(external, name), marker);
      if (linkedParent) {
        await rm(join(source, "architecture/foundation"), { recursive: true });
        await symlink(external, join(source, "architecture/foundation"), "junction");
      } else {
        await rm(join(source, "architecture/foundation", name));
        await symlink(join(external, name), join(source, "architecture/foundation", name));
      }
      const result = await runNode(
        [
          "--permission",
          "--allow-fs-read=*",
          join(source, "scripts/renamed-consumer.ts"),
          "--persistent",
          destination,
          "linked-copy-control",
          "@guard/",
        ],
        source,
        [1],
      );
      assert.match(
        result.stderr,
        /Rename inputs require ordinary (?:files|directories): architecture\/foundation\//u,
      );
      assert.ok(result.stderr.includes(`architecture/foundation/${name}`));
      assert.doesNotMatch(result.stderr, /ERR_ACCESS_DENIED/u);
      await assert.rejects(lstat(destination), { code: "ENOENT" });
      assert.equal(await readFile(join(external, name), "utf8"), marker);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

await test("canonical destination preserves a different lexical path after a bounded copy failure", async () => {
  const temporary = await mkdtemp(join(await realpath(tmpdir()), "starter-canonical-copy-"));
  const source = join(temporary, "source");
  const logical = join(temporary, "logical");
  const physical = join(temporary, "physical");
  try {
    await mkdir(source);
    await mkdir(join(logical, "copy"), { recursive: true });
    await mkdir(join(physical, "nested"), { recursive: true });
    await symlink(join(physical, "nested"), join(logical, "bridge"), "junction");
    const marker = '{"name":"outside-copy-marker"}\n';
    await writeFile(join(logical, "copy/package.json"), marker);
    await copyRenameEntrypoint(source);
    const input = {
      consumerRoot: source,
      projectId: "template-rename-guard",
      ownerId: "architecture",
    };
    const plan = await docsInitPlan(input);
    const applied = await docsInitApply({ ...input, expectedPlanDigest: plan.planDigest });
    assert.ok("receiptOutcome" in applied && applied.receiptOutcome === "applied");
    for (const path of [
      "packages/feature",
      "apps",
      "tokens",
      "architecture/foundation",
      "tests",
      "examples",
    ]) {
      await mkdir(join(source, path), { recursive: true });
    }
    const files = {
      "packages/feature/package.json": '{"name":"@source/feature"}',
      "pnpm-workspace.yaml": "packages: [packages/*]\n",
      "foundation.config.yaml": "project:\n  id: template-rename-guard\n",
      "architecture/package-catalog.yaml": "packages: {}\n",
      "architecture/foundation/scaffolding.yaml": "projectId: template-rename-guard\n",
      "architecture/foundation/source-dependencies.yaml": "schemaVersion: 1\n",
      "architecture/foundation/dependency-declarations.yaml": 'reservedScopes: ["@source/"]\n',
      "architecture/foundation/quality-source-topology.json": "{}\n",
    };
    for (const [path, bytes] of Object.entries(files)) {
      await writeFile(join(source, path), bytes);
    }
    // Retain the raw symlink/.. route. path.join would erase the condition under test.
    const destination = `${logical}/bridge/../copy`;
    const result = await runNode(
      [
        "--permission",
        "--allow-fs-read=*",
        `--allow-fs-write=${temporary}`,
        join(source, "scripts/renamed-consumer.ts"),
        "--persistent",
        destination,
        "true",
        "@guard/",
      ],
      source,
      [1],
    );
    // Child execution is deliberately refused only after the copy/rewrite phase.
    assert.match(result.stderr, /ChildProcess/u);
    assert.equal(await readFile(join(logical, "copy/package.json"), "utf8"), marker);
    await assert.rejects(lstat(join(physical, "copy")), { code: "ENOENT" });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

await test("relative worktrees preserve native authority and independent metadata in their adopted profile", async () => {
  const temporary = await mkdtemp(join(await realpath(tmpdir()), "starter-relative-git-copy-"));
  const source = join(temporary, "source");
  const metadata = join(temporary, "metadata");
  const destination = join(temporary, "destination");
  try {
    await (await prepareConsumerCopy()).copy(source);
    await runGit(["init", "--separate-git-dir", metadata], source);
    await writeFile(join(source, ".git"), "gitdir: ../metadata\n");
    await writeFile(join(metadata, "info/exclude"), "node_modules\n");
    await runGit(["add", "--", "."], source);
    await symlink(join(repositoryRoot, "node_modules"), join(source, "node_modules"), "junction");
    const index = await readFile(join(metadata, "index"));
    const gitRoot = await runGit(["rev-parse", "--show-toplevel"], source);
    const gitDirectory = await runGit(["rev-parse", "--absolute-git-dir"], source);
    assert.equal(await realpath(gitRoot.stdout.replace(/\n$/u, "")), await realpath(source));
    assert.equal(await realpath(gitDirectory.stdout.replace(/\n$/u, "")), await realpath(metadata));
    const managedInput = await lstat(
      join(source, "architecture/foundation/docs-consumer-integration.json"),
    ).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return;
      }
      throw error;
    });
    if (managedInput === undefined) {
      const info = await docsInfoV2({ consumerRoot: source, profilePath: "docs.config.yaml" });
      assert.equal(info.exitCode, 0);
      assert.equal(info.envelope.outcome, "success");
      assert.deepEqual(info.envelope.diagnostics, []);
    }
    const result = await runNode(
      [
        join(source, "scripts/renamed-consumer.ts"),
        destination,
        "metadata-control",
        "@agent-teams/",
      ],
      source,
      [1],
    );
    if (managedInput !== undefined) {
      assert.match(
        result.stdout,
        /Managed damaged-asset refusal: actual native diagnostic and source preservation PASS/u,
      );
    } else {
      assert.doesNotMatch(
        result.stdout,
        /managed-source-controller|Managed damaged-asset refusal/u,
      );
    }
    assert.match(result.stderr, /npm scope is already used by an external dependency/u);
    assert.equal(await readFile(join(source, ".git"), "utf8"), "gitdir: ../metadata\n");
    assert.deepEqual(await readFile(join(metadata, "index")), index);
    await assert.rejects(lstat(destination), { code: "ENOENT" });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
