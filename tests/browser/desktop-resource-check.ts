import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

/** Inspect the actual packaged resource, not the temporary pre-packaging export. */
export async function assertPackagedDesktopResources(root: string): Promise<void> {
  const htmlFiles: string[] = [];
  const jsFiles: string[] = [];
  async function walk(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      assert.ok(!entry.isSymbolicLink(), `Packaged desktop resource contains a symlink: ${path}`);
      if (entry.isDirectory()) {
        await walk(path);
      } else {
        assert.ok(
          entry.isFile(),
          `Packaged desktop resource contains an unsupported entry: ${path}`,
        );
        assert.ok(
          !/\.map$/iu.test(entry.name),
          `Packaged desktop resource contains a source map: ${path}`,
        );
        if (/\.html$/iu.test(entry.name)) {
          htmlFiles.push(path);
        }
        if (/\.js$/iu.test(entry.name)) {
          jsFiles.push(path);
        }
      }
    }
  }
  await walk(root);
  assert.ok(
    htmlFiles.length > 0 && jsFiles.length > 0,
    "Packaged desktop resource must contain HTML and JavaScript",
  );
}
