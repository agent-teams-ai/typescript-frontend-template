import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readGitInventory, runGit } from "../../scripts/command.ts";
import { prepareConsumerCopy } from "../../scripts/copy-consumer.ts";

await test("Expo development output stays local and retained copies reject unknown inputs", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "starter-expo-copy-"));
  const source = join(temporary, "source");
  const app = join(source, "apps/universal");
  const ignore =
    "# Keep this project's local rules\n/.expo/\nexpo-env.d.ts\n!*/**/expo-env.d.ts\ncustom-local.txt\n";
  const declaration = '/// <reference types="expo/types" />\n';
  try {
    await mkdir(app, { recursive: true });
    await writeFile(join(app, ".gitignore"), ignore);
    await writeFile(join(app, "app.ts"), "export {};\n");
    await runGit(["init"], source);
    await runGit(["add", "--", "."], source);
    const index = await readFile(join(source, ".git/index"));
    await mkdir(join(app, ".expo/types"), { recursive: true });
    await writeFile(join(app, ".expo/settings.json"), '{"local":true}');
    await writeFile(join(app, ".expo/types/router.d.ts"), declaration);
    await writeFile(join(app, "expo-env.d.ts"), declaration);
    await writeFile(join(app, "custom-local.txt"), "local preference\n");
    assert.deepEqual(await readGitInventory("untracked", source), []);
    const destination = join(temporary, "copy");
    const selection = await prepareConsumerCopy(true, source);
    await selection.copy(destination);
    for (const path of [".expo", "expo-env.d.ts", "custom-local.txt"]) {
      await assert.rejects(lstat(join(destination, "apps/universal", path)), { code: "ENOENT" });
    }
    assert.equal(await readFile(join(destination, "apps/universal/.gitignore"), "utf8"), ignore);
    assert.equal(
      await readFile(join(destination, "apps/universal/app.ts"), "utf8"),
      "export {};\n",
    );
    for (const path of [
      "new-source.ts",
      "unexpected.txt",
      "custom/.gitignore",
      "src/expo-env.d.ts",
      "src/deep/expo-env.d.ts",
    ]) {
      await mkdir(join(app, path, ".."), { recursive: true });
      const marker = `untracked input: ${path}\n`;
      await writeFile(join(app, path), marker);
      await assert.rejects(prepareConsumerCopy(true, source), /no nonignored untracked files/u);
      assert.equal(await readFile(join(app, path), "utf8"), marker);
      await rm(join(app, path));
    }
    assert.equal(await readFile(join(app, ".gitignore"), "utf8"), ignore);
    assert.equal(await readFile(join(app, "expo-env.d.ts"), "utf8"), declaration);
    assert.deepEqual(await readFile(join(source, ".git/index")), index);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

await test("portable folder copies omit only the universal application's Expo output", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "starter-portable-expo-copy-"));
  const source = join(temporary, "source");
  try {
    const files = {
      "apps/universal/.expo/settings.json": "local development state\n",
      "apps/universal/expo-env.d.ts": '/// <reference types="expo/types" />\n',
      "apps/universal/.gitignore": "/.expo/\nexpo-env.d.ts\n",
      "apps/universal/src/owned.d.ts": "export type Owned = string;\n",
      "apps/other/expo-env.d.ts": "export type Other = string;\n",
      "apps/other/.expo/owned.txt": "another application's explicit copy input\n",
    };
    for (const [path, bytes] of Object.entries(files)) {
      await mkdir(join(source, path, ".."), { recursive: true });
      await writeFile(join(source, path), bytes);
    }
    const destination = join(temporary, "copy");
    await (await prepareConsumerCopy(true, source)).copy(destination);
    for (const path of ["apps/universal/.expo", "apps/universal/expo-env.d.ts"]) {
      await assert.rejects(lstat(join(destination, path)), { code: "ENOENT" });
    }
    for (const path of [
      "apps/universal/.gitignore",
      "apps/universal/src/owned.d.ts",
      "apps/other/expo-env.d.ts",
      "apps/other/.expo/owned.txt",
    ]) {
      assert.equal(
        await readFile(join(destination, path), "utf8"),
        files[path as keyof typeof files],
      );
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
