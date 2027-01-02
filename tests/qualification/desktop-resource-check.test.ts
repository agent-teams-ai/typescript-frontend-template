import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { assertPackagedDesktopResources } from "../browser/desktop-resource-check.ts";
import { packagedDesktopResourceDirectory } from "../browser/desktop-target.ts";

void test("packaged resource paths match Electron Packager platforms", () => {
  assert.equal(
    packagedDesktopResourceDirectory("/out/app", "Example", "darwin"),
    join("/out/app", "Example.app", "Contents", "Resources", "desktop"),
  );
  assert.equal(
    packagedDesktopResourceDirectory("/out/app", "Example", "linux"),
    join("/out/app", "resources", "desktop"),
  );
  assert.equal(
    packagedDesktopResourceDirectory("/out/app", "Example", "win32"),
    join("/out/app", "resources", "desktop"),
  );
});

void test("packaged resource requires content and rejects source maps", async () => {
  const root = await mkdtemp(join(tmpdir(), "desktop-resource-check-"));
  await assert.rejects(assertPackagedDesktopResources(root), /must contain HTML and JavaScript/u);
  await writeFile(join(root, "index.html"), "html");
  await writeFile(join(root, "index.js"), "js");
  await assertPackagedDesktopResources(root);
  await writeFile(join(root, "index.js.map"), "source map");
  await assert.rejects(assertPackagedDesktopResources(root), /contains a source map/u);
});
