import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { repositoryRoot } from "./command.ts";
import { assertCopyPath } from "./copy-consumer.ts";
import { readFeatureProfile } from "./feature-profile.ts";

/** Clean only the declared Library-profile packages' owned build outputs. */
export async function cleanPackages(root = repositoryRoot): Promise<void> {
  const profile = await readFeatureProfile(root);
  const roots = profile.modules.map((module) => module.root);
  assert.equal(new Set(roots).size, roots.length, "Duplicate package root in the FMS profile.");
  // Validate every owner before removing any output.
  for (const path of roots) {
    assert.match(path, /^packages\/[a-zA-Z0-9][a-zA-Z0-9._-]*$/u);
    await assertCopyPath(root, path, "directory");
    await assertCopyPath(root, `${path}/package.json`);
  }
  for (const path of roots) {
    for (const output of ["dist", ".cache"]) {
      await rm(join(root, path, output), { recursive: true, force: true });
    }
  }
}

if (import.meta.main) {
  await cleanPackages();
}
