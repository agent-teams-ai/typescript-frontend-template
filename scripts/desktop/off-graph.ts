import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import { sourceMapReferencesLiveHost } from "./export-source-map.ts";

/** Source paths are build evidence, not a proof of semantic mapping completeness. */
export async function assertDesktopOffGraph(root: string): Promise<number> {
  const maps: string[] = [];
  const bundles: string[] = [];
  const pages: string[] = [];
  async function visit(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      assert.ok(!entry.isSymbolicLink(), "Desktop export must not contain symlinks");
      if (entry.isDirectory()) {
        await visit(path);
      } else {
        assert.ok(entry.isFile(), "Desktop export contains an unsupported entry");
        assert.ok(
          !/\.(?:mjs|cjs|jsx|wasm)$/iu.test(entry.name),
          `Unsupported desktop executable format: ${path}`,
        );
        if (entry.name.endsWith(".map")) {
          maps.push(path);
        }
        if (entry.name.endsWith(".js")) {
          bundles.push(path);
        }
        if (entry.name.endsWith(".html")) {
          pages.push(path);
        }
      }
    }
  }
  await visit(root);
  assert.ok(bundles.length > 0, "Desktop export did not produce JavaScript bundles");
  const mapSet = new Set(maps);
  for (const bundle of bundles) {
    assert.ok(mapSet.has(`${bundle}.map`), `Desktop bundle lacks its source map: ${bundle}`);
  }
  for (const path of maps) {
    const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
    assert.equal(
      sourceMapReferencesLiveHost(parsed),
      false,
      `Desktop export contains live Host/LMU: ${path}`,
    );
  }
  assert.ok(pages.length > 0, "Desktop export did not produce an HTML entry");
  const paths = new Set(bundles.map((path) => relative(root, path).split(sep).join("/")));
  for (const page of pages) {
    const html = await readFile(page, "utf8");
    assert.ok(
      !html.includes("\0") && !/\bon[a-z]+\s*=/iu.test(html),
      "Desktop HTML contains an event handler or NUL",
    );
    let scripts = 0;
    const remainder = html.replace(
      /<script src="([a-zA-Z0-9_./-]+\.js)" defer><\/script>/gu,
      (_match, src: string) => {
        const name = src.startsWith("/") ? src.slice(1) : src;
        assert.ok(
          !name.split("/").includes("..") && paths.has(name),
          `Desktop HTML references an unknown bundle: ${src}`,
        );
        scripts++;
        return "";
      },
    );
    assert.ok(
      scripts > 0 && !/<\s*script\b/iu.test(remainder),
      "Desktop HTML contains unsupported or inline scripts",
    );
  }
  return maps.length;
}
