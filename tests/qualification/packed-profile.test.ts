import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { consumerProfiles } from "../../scripts/packed-consumers.ts";

const packed = { id: "contracts", name: "@example/contracts", archive: "unused.tgz" };
const profile = {
  id: "contracts",
  packages: [packed.name],
  entry: "tests/entry.ts",
  files: ["tests/helper.ts"],
  portable: true,
};

async function fixture(t: TestContext) {
  const parent = await mkdtemp(join(tmpdir(), "packed-profile-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "source");
  await mkdir(join(root, "tests"), { recursive: true });
  for (const name of ["entry", "helper"]) {
    await writeFile(join(root, "tests", `${name}.ts`), "export {};\n");
  }
  const configure = (profiles: readonly unknown[]) =>
    writeFile(
      join(root, "toolchain.config.json"),
      JSON.stringify({ consumers: { packageRoots: ["packages"], profiles } }),
    );
  return { root, parent, configure };
}

await test("the supplement consumes the native roster and defaults nonportable profiles", async (t) => {
  const f = await fixture(t);
  await f.configure([profile]);
  const [actual] = await consumerProfiles(f.root, [packed]);
  assert.deepEqual(actual, {
    id: profile.id,
    packages: [packed],
    peers: {},
    portable: true,
    source: profile.entry,
    files: profile.files,
  });
  await f.configure([{ ...profile, portable: undefined }]);
  assert.equal((await consumerProfiles(f.root, [packed]))[0]?.portable, false);
});

await test("direct supplement use refuses escaping IDs, paths and linked source ancestors", async (t) => {
  const f = await fixture(t);
  for (const bad of [
    { ...profile, id: "../escape" },
    { ...profile, entry: join(f.parent, "outside.ts") },
    { ...profile, entry: "tests/../tests/entry.ts" },
    { ...profile, entry: "tests\\entry.ts" },
    { ...profile, files: ["../outside.ts"] },
    { ...profile, files: ["package.json"] },
    { ...profile, install: ["../outside"] },
  ]) {
    await f.configure([bad]);
    await assert.rejects(consumerProfiles(f.root, [packed]));
  }
  await f.configure([profile, profile]);
  await assert.rejects(consumerProfiles(f.root, [packed]), /IDs must be unique/u);
  const outside = join(f.parent, "outside");
  await mkdir(outside);
  await writeFile(join(outside, "entry.ts"), "export {};\n");
  await symlink(
    outside,
    join(f.root, "tests", "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  for (const bad of [
    { ...profile, entry: "tests/linked/entry.ts" },
    { ...profile, files: ["tests/linked/entry.ts"] },
  ]) {
    await f.configure([bad]);
    await assert.rejects(consumerProfiles(f.root, [packed]), /ordinary directories/u);
  }
});
