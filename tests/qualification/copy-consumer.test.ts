import assert from "node:assert/strict";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readGitInventory, runGit } from "../../scripts/command.ts";
import { prepareConsumerCopy, prepareConsumerIdentity } from "../../scripts/copy-consumer.ts";

await test("retained copies rename original identities once and preserve external dependencies", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "starter-copy-identity-"));
  const source = join(temporary, "source");
  const copied = join(temporary, "copied");
  const input = {
    "package.json": JSON.stringify({
      name: "@source/original-project",
      devDependencies: { "@source/feature": "workspace:*", "@external/tool": "1.0.0" },
    }),
    "packages/feature/package.json": JSON.stringify({
      name: "@source/feature",
      peerDependencies: { "@peers/runtime": "1.0.0" },
    }),
    "foundation.config.yaml":
      "project:\n  id: original-project\notherPath: original-project/unchanged\n",
    "architecture/foundation/scaffolding.yaml": "projectId: original-project\n",
  };
  try {
    for (const root of [source, copied]) {
      await mkdir(join(root, "packages/feature"), { recursive: true });
      await mkdir(join(root, "architecture/foundation"), { recursive: true });
    }
    for (const [path, bytes] of Object.entries(input)) {
      await writeFile(join(source, path), bytes);
    }
    const selection = await prepareConsumerCopy(false, source);
    for (const scope of ["@external/", "@peers/"]) {
      await assert.rejects(
        prepareConsumerIdentity(source, "next", scope, selection.includes),
        /npm scope is already used by an external dependency/u,
      );
    }
    const first = await prepareConsumerIdentity(
      source,
      "original-project-next",
      "@copy/",
      selection.includes,
    );
    for (const [path, bytes] of Object.entries(input)) {
      await writeFile(join(copied, path), first(bytes, path));
    }
    const firstManifest = await readFile(join(copied, "package.json"), "utf8");
    assert.equal(
      firstManifest,
      JSON.stringify({
        name: "@copy/original-project-next",
        devDependencies: { "@copy/feature": "workspace:*", "@external/tool": "1.0.0" },
      }),
    );
    assert.equal(
      await readFile(join(copied, "foundation.config.yaml"), "utf8"),
      'project:\n  id: "original-project-next"\notherPath: original-project/unchanged\n',
    );
    assert.equal(
      first('reservedScopes: ["@source/"]', "architecture/foundation/dependency-declarations.yaml"),
      'reservedScopes: ["@copy/"]',
    );
    assert.equal(
      first('import "@source/feature/node"; import "@source/feature-other";', "consumer.ts"),
      'import "@copy/feature/node"; import "@source/feature-other";',
    );
    const second = await prepareConsumerIdentity(
      copied,
      "node",
      "@again/",
      (await prepareConsumerCopy(false, copied)).includes,
    );
    assert.equal(
      second(firstManifest, "package.json"),
      JSON.stringify({
        name: "@again/node",
        devDependencies: { "@again/feature": "workspace:*", "@external/tool": "1.0.0" },
      }),
    );
    assert.equal(
      second('import "node:fs"; const id = "original-project-next";', "consumer.ts"),
      'import "node:fs"; const id = "original-project-next";',
    );
    await assert.rejects(
      prepareConsumerIdentity(source, "feature", "@copy/", selection.includes),
      /Project and workspace package names must be distinct/u,
    );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

await test("Git copies a trailing-space worktree and refuses untracked permanent inputs", async () => {
  const root = await mkdtemp(join(tmpdir(), "starter-git-copy-"));
  const source = join(root, "source ");
  const metadata = join(root, "metadata");
  try {
    await mkdir(source);
    // Native Git creates a .git file, as it does for separate working trees.
    await runGit(["init", "--separate-git-dir", metadata], source);
    await mkdir(join(source, "src"));
    await mkdir(join(source, ".docs-protocol/cache"), { recursive: true });
    await writeFile(join(source, ".gitignore"), "local-note.txt\n.docs-protocol/cache/\n");
    await writeFile(join(source, "src/tracked.txt"), "staged bytes\n");
    await writeFile(join(source, "src/omitted.txt"), "inert selected omission\n");
    await writeFile(join(source, "tracked-now-ignored.txt"), "maintained bytes\n");
    await writeFile(join(source, "src/line\nbreak.txt"), "NUL-delimited name\n");
    await symlink("src/tracked.txt", join(source, "relative-link"));
    await runGit(["add", "--", "."], source);
    await writeFile(join(source, "src/tracked.txt"), "live working-tree bytes\n");
    await writeFile(join(source, "src/new.txt"), "new maintained bytes\n");
    await writeFile(
      join(source, ".gitignore"),
      "local-note.txt\n.docs-protocol/cache/\ntracked-now-ignored.txt\n",
    );
    await writeFile(join(source, "local-note.txt"), "inert ignored local marker\n");
    await writeFile(join(source, ".docs-protocol/cache/entry.txt"), "inert Docs cache marker\n");
    const index = await readFile(join(metadata, "index"));

    await assert.rejects(prepareConsumerCopy(true, source), /no nonignored untracked files/u);
    const disposable = join(root, "disposable");
    await (await prepareConsumerCopy(false, source)).copy(disposable, ["src/omitted.txt"]);
    assert.equal(
      await readFile(join(disposable, "src/tracked.txt"), "utf8"),
      "live working-tree bytes\n",
    );
    assert.equal(await readFile(join(disposable, "src/new.txt"), "utf8"), "new maintained bytes\n");
    assert.equal(
      await readFile(join(disposable, "tracked-now-ignored.txt"), "utf8"),
      "maintained bytes\n",
    );
    assert.equal(
      await readFile(join(disposable, "src/line\nbreak.txt"), "utf8"),
      "NUL-delimited name\n",
    );
    assert.equal(await readlink(join(disposable, "relative-link")), "src/tracked.txt");
    for (const path of [".git", "local-note.txt", ".docs-protocol/cache", "src/omitted.txt"]) {
      await assert.rejects(lstat(join(disposable, path)), { code: "ENOENT" });
    }
    assert.deepEqual(await readFile(join(metadata, "index")), index);
    assert.equal(
      await readFile(join(source, "src/tracked.txt"), "utf8"),
      "live working-tree bytes\n",
    );
    assert.equal(
      await readFile(join(source, "local-note.txt"), "utf8"),
      "inert ignored local marker\n",
    );

    await runGit(["add", "--", "src/new.txt"], source);
    const stagedIndex = await readFile(join(metadata, "index"));
    const permanent = join(root, "permanent");
    await (await prepareConsumerCopy(true, source)).copy(permanent);
    assert.equal(await readFile(join(permanent, "src/new.txt"), "utf8"), "new maintained bytes\n");
    assert.equal(
      await readFile(join(permanent, "src/tracked.txt"), "utf8"),
      "live working-tree bytes\n",
    );
    assert.deepEqual(await readFile(join(metadata, "index")), stagedIndex);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test("portable directory copies omit owned cache; invalid Git metadata never falls back", async () => {
  const root = await mkdtemp(join(tmpdir(), "starter-portable-copy-"));
  const source = join(root, "source");
  try {
    await mkdir(join(source, ".docs-protocol/cache"), { recursive: true });
    await writeFile(join(source, ".gitignore"), "local-note.txt\n");
    await writeFile(join(source, "local-note.txt"), "explicit directory-copy input\n");
    await writeFile(join(source, ".docs-protocol/cache/entry.txt"), "inert Docs cache marker\n");
    const destination = join(root, "copy");
    await (await prepareConsumerCopy(true, source)).copy(destination);
    assert.equal(
      await readFile(join(destination, "local-note.txt"), "utf8"),
      "explicit directory-copy input\n",
    );
    await assert.rejects(lstat(join(destination, ".docs-protocol/cache")), { code: "ENOENT" });

    await mkdir(join(source, ".git"));
    await assert.rejects(prepareConsumerCopy(true, source), /Git command failed/u);
    await assert.rejects(readGitInventory("tracked", source), /Git command failed/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test("Git inventory exceeds diagnostic capture without truncating NUL-delimited paths", async () => {
  const source = await mkdtemp(join(tmpdir(), "starter-large-inventory-"));
  const paths = Array.from(
    { length: 9_000 },
    (_, index) => `${"p".repeat(232)}-${String(index).padStart(4, "0")}-é\n.txt`,
  );
  assert.ok(Buffer.byteLength(paths.join("\0") + "\0") > 2 * 1024 * 1024);
  try {
    await runGit(["init"], source);
    for (let start = 0; start < paths.length; start += 100) {
      await Promise.all(
        paths.slice(start, start + 100).map((path) => writeFile(join(source, path), "")),
      );
    }
    await assert.rejects(runGit(["ls-files", "-z", "--others", "--exclude-standard"], source), {
      code: "output-limit",
    });
    assert.deepEqual(await readGitInventory("untracked", source), paths);
    const untracked = await prepareConsumerCopy(false, source);
    assert.ok(paths.every((path) => untracked.includes(path)));
    assert.equal(untracked.includes("not-selected.txt"), false);
    await assert.rejects(prepareConsumerCopy(true, source), /no nonignored untracked files/u);

    await runGit(["add", "--", "."], source);
    const before = await readFile(join(source, ".git/index"));
    const tracked = await prepareConsumerCopy(true, source);
    assert.ok(paths.every((path) => tracked.includes(path)));
    assert.equal(tracked.includes("not-selected.txt"), false);
    assert.deepEqual(await readFile(join(source, ".git/index")), before);
  } finally {
    await rm(source, { recursive: true, force: true });
  }
});

await test("retained YAML identities remain strings through a second copy", async () => {
  const source = await mkdtemp(join(tmpdir(), "starter-copy-yaml-"));
  const inputs = {
    "package.json": '{"name":"@source/original"}',
    "packages/feature/package.json": '{"name":"@source/feature"}',
    "foundation.config.yaml": "project:\n  id: original\n",
    "architecture/foundation/scaffolding.yaml": "projectId: original\n",
  };
  try {
    await mkdir(join(source, "packages/feature"), { recursive: true });
    await mkdir(join(source, "architecture/foundation"), { recursive: true });
    for (const [path, bytes] of Object.entries(inputs)) {
      await writeFile(join(source, path), bytes);
    }
    for (const projectId of ["true", "null"]) {
      const selection = await prepareConsumerCopy(false, source);
      const rewrite = await prepareConsumerIdentity(
        source,
        projectId,
        "@copy/",
        selection.includes,
      );
      for (const path of Object.keys(inputs)) {
        await writeFile(
          join(source, path),
          rewrite(await readFile(join(source, path), "utf8"), path),
        );
      }
      for (const path of ["foundation.config.yaml", "architecture/foundation/scaffolding.yaml"]) {
        const field = (await readFile(join(source, path), "utf8")).match(/(?:id|projectId): (.+)/u);
        assert.ok(field !== null && field[1] !== undefined);
        assert.equal(JSON.parse(field[1]), projectId);
      }
    }
  } finally {
    await rm(source, { recursive: true, force: true });
  }
});

await test("workspace identity uses the copy selection and requires selected manifests", async () => {
  const root = await mkdtemp(join(tmpdir(), "starter-selected-identity-"));
  const source = join(root, "source");
  try {
    await mkdir(join(source, "packages/feature"), { recursive: true });
    await writeFile(join(source, "package.json"), '{"name":"@source/original"}');
    await writeFile(join(source, "packages/feature/package.json"), '{"name":"@source/feature"}');
    await writeFile(join(source, ".gitignore"), "packages/scratch/\n");
    await runGit(["init"], source);
    await runGit(["add", "--", "."], source);
    await mkdir(join(source, "packages/scratch"));
    const selection = await prepareConsumerCopy(true, source);
    const rewrite = await prepareConsumerIdentity(source, "copy", "@copy/", selection.includes);
    assert.equal(rewrite('"@source/feature"', "package.json"), '"@copy/feature"');
    await selection.copy(join(root, "copy"));
    await assert.rejects(lstat(join(root, "copy/packages/scratch")), { code: "ENOENT" });

    await mkdir(join(source, "packages/missing"));
    await writeFile(join(source, "packages/missing/maintained.ts"), "export {};\n");
    await runGit(["add", "--", "packages/missing/maintained.ts"], source);
    await assert.rejects(
      prepareConsumerIdentity(
        source,
        "copy",
        "@copy/",
        (await prepareConsumerCopy(true, source)).includes,
      ),
      /Selected copy requires a maintained manifest: packages\/missing\/package\.json/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test("unsupported Git links refuse copying without losing their local contents", async () => {
  const source = await mkdtemp(join(tmpdir(), "starter-gitlink-copy-"));
  try {
    await runGit(["init"], source);
    await mkdir(join(source, "packages/submodule"), { recursive: true });
    const marker = join(source, "packages/submodule/local.txt");
    await writeFile(marker, "local submodule replacement must survive\n");
    // Native Git stores an index-only gitlink marker; no submodule is fetched.
    await runGit(
      ["update-index", "--add", "--cacheinfo", `160000,${"1".repeat(40)},packages/submodule`],
      source,
    );
    assert.equal((await runGit(["ls-files", "--others", "--exclude-standard"], source)).stdout, "");
    const index = await readFile(join(source, ".git/index"));
    for (const persistent of [false, true]) {
      await assert.rejects(
        prepareConsumerCopy(persistent, source),
        /Unsupported Git index mode 160000 at packages\/submodule\. Gitlinks cannot be copied/u,
      );
    }
    assert.equal(await readFile(marker, "utf8"), "local submodule replacement must survive\n");
    assert.deepEqual(await readFile(join(source, ".git/index")), index);
  } finally {
    await rm(source, { recursive: true, force: true });
  }
});

await test("selected workspace roots cannot redirect qualification writes through a symlink", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "starter-workspace-link-"));
  const source = join(temporary, "source");
  const external = join(temporary, "external");
  try {
    await mkdir(join(source, "packages"), { recursive: true });
    await mkdir(join(external, "dist"), { recursive: true });
    await writeFile(join(source, "package.json"), '{"name":"@source/original"}');
    await writeFile(join(external, "package.json"), '{"name":"@source/feature"}');
    const marker = join(external, "dist/marker.js");
    await writeFile(marker, "external generated output must survive\n");
    await symlink(external, join(source, "packages/feature"), "junction");
    await runGit(["init"], source);
    await runGit(["add", "--", "."], source);
    const index = await readFile(join(source, ".git/index"));
    for (const persistent of [false, true]) {
      const selection = await prepareConsumerCopy(persistent, source);
      await assert.rejects(
        prepareConsumerIdentity(source, "copy", "@copy/", selection.includes),
        /Rename inputs require ordinary directories: packages\/feature/u,
      );
    }
    assert.equal(await readFile(marker, "utf8"), "external generated output must survive\n");
    assert.deepEqual(await readFile(join(source, ".git/index")), index);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

await test("workspace renames leave external names, URLs and unrelated config fields alone", async () => {
  const source = await mkdtemp(join(tmpdir(), "starter-app-identity-"));
  try {
    await mkdir(join(source, "packages/feature"), { recursive: true });
    await mkdir(join(source, "apps/universal"), { recursive: true });
    await writeFile(join(source, "package.json"), '{"name":"@source/original-project"}');
    await writeFile(join(source, "packages/feature/package.json"), '{"name":"@source/feature"}');
    await writeFile(join(source, "apps/universal/package.json"), '{"name":"@source/universal"}');
    const rewrite = await prepareConsumerIdentity(source, "next", "@copy/", () => true);
    const input = `slug: 'original-project',\nscheme: 'original-project',\nurl: 'https://example.org/original-project',\nexternal: '@source/external',\npackage: '@source/feature',\nuri: 'original-project://local',\n`;
    assert.equal(
      rewrite(input, "apps/universal/app.config.ts"),
      `slug: 'original-project',\nscheme: 'original-project',\nurl: 'https://example.org/original-project',\nexternal: '@source/external',\npackage: '@copy/feature',\nuri: 'original-project://local',\n`,
    );
    assert.equal(
      rewrite(
        "https://example.org/original-project @source/external @source/universal",
        "apps/universal/src/index.ts",
      ),
      "https://example.org/original-project @source/external @copy/universal",
    );
  } finally {
    await rm(source, { recursive: true, force: true });
  }
});

await test("a retained rebranded product copy gets new development identity and cannot inherit release IDs", async () => {
  const source = await mkdtemp(join(tmpdir(), "starter-product-identity-"));
  try {
    await mkdir(join(source, "packages/feature"), { recursive: true });
    await writeFile(join(source, "package.json"), '{"name":"@source/original-project"}');
    await writeFile(join(source, "packages/feature/package.json"), '{"name":"@source/feature"}');
    const original = {
      id: "lasting-id",
      channel: "stable",
      name: "Renamed product",
      release: {
        desktopBundleId: "dev.company.original",
        iosBundleIdentifier: "dev.company.original",
        androidPackage: "dev.company.original",
        urlScheme: "original-owned",
      },
    };
    const rewrite = await prepareConsumerIdentity(source, "second-product", "@second/", () => true);
    const renamed = JSON.parse(
      rewrite(JSON.stringify(original), "product-identity.json"),
    ) as typeof original;
    assert.deepEqual(renamed, {
      id: "second-product",
      channel: "development",
      name: "second-product Development",
      release: {
        desktopBundleId: "org.example.document-studio",
        iosBundleIdentifier: "org.example.document-studio",
        androidPackage: "org.example.documentstudio",
        urlScheme: "example-document-studio",
      },
    });
    const untouched = JSON.stringify(original);
    assert.equal(rewrite(untouched, "unowned-identity.json"), untouched);
    await writeFile(
      join(source, "package.json"),
      rewrite('{"name":"@source/original-project"}', "package.json"),
    );
    await writeFile(join(source, "packages/feature/package.json"), '{"name":"@second/feature"}');
    const second = await prepareConsumerIdentity(source, "third-product", "@third/", () => true);
    assert.equal(
      (JSON.parse(second(JSON.stringify(renamed), "product-identity.json")) as typeof original).id,
      "third-product",
    );
  } finally {
    await rm(source, { recursive: true, force: true });
  }
});
