import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import {
  sourceMapContainsSource,
  sourceMapReferencesLiveHost,
  sourceMapSourceContents,
} from "./export-source-map.ts";

/** Source paths are build evidence, not a proof of semantic mapping completeness. */
async function assertDesktopGraph(
  root: string,
  mode: "off" | "desktop-dev-on",
  identitySource?: string,
): Promise<number> {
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
  const bundleSet = new Set(bundles);
  const parsedMaps = new Map<string, unknown>();
  for (const path of maps) {
    if (mode === "desktop-dev-on") {
      assert.ok(bundleSet.has(path.slice(0, -4)), `Desktop live source map has no bundle: ${path}`);
    }
    const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
    parsedMaps.set(relative(root, path.slice(0, -4)).split(sep).join("/"), parsed);
    if (mode === "off") {
      assert.equal(
        sourceMapReferencesLiveHost(parsed),
        false,
        `Desktop export contains live Host/LMU: ${path}`,
      );
    } else {
      assert.equal(
        sourceMapContainsSource(parsed, "DocumentLiveTestHost"),
        false,
        `Desktop export contains TEST Host: ${path}`,
      );
      assert.equal(
        sourceMapContainsSource(parsed, "DocumentLiveTestEntryB"),
        false,
        `Desktop export contains TEST entry: ${path}`,
      );
    }
  }
  assert.ok(pages.length > 0, "Desktop export did not produce an HTML entry");
  if (mode === "desktop-dev-on") {
    assert.deepEqual(
      pages,
      [join(root, "index.html")],
      "Desktop live export must have one root page",
    );
  }
  const paths = new Set(bundles.map((path) => relative(root, path).split(sep).join("/")));
  const referenced = new Set<string>();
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
        referenced.add(name);
        scripts++;
        return "";
      },
    );
    assert.ok(
      scripts > 0 && !/<\s*script\b/iu.test(remainder),
      "Desktop HTML contains unsupported or inline scripts",
    );
  }
  if (mode === "desktop-dev-on") {
    // Expo Router loads route chunks through literal bundle paths in Metro's
    // emitted dependency tables. Follow only known exported files from HTML
    // entries; source paths and string references are bounded build evidence,
    // while the hosted product journey verifies actual execution.
    const pending = [...referenced];
    for (let index = 0; index < pending.length; index++) {
      const current = pending[index];
      assert.ok(current !== undefined);
      const script = await readFile(join(root, current), "utf8");
      for (const path of paths) {
        const quoted = `/${path}`;
        if (
          !referenced.has(path) &&
          (script.includes(JSON.stringify(quoted)) || script.includes(`'${quoted}'`))
        ) {
          referenced.add(path);
          pending.push(path);
        }
      }
    }
    const referencedMaps = [...referenced].map((name) => parsedMaps.get(name));
    assert.ok(
      referencedMaps.some((map) =>
        sourceMapContainsSource(map, "createDocumentApiDesktopLive.web"),
      ) && referencedMaps.some((map) => sourceMapContainsSource(map, "DocumentProductBrowser.web")),
      "Desktop live export lacks the selected product entry or Host in its HTML bundles",
    );
    assert.equal(typeof identitySource, "string", "Desktop live identity evidence is required");
    const identities = referencedMaps.flatMap((map) =>
      sourceMapSourceContents(map, "/src/productIdentity.ts"),
    );
    assert.ok(
      identities.length > 0 && identities.every((content) => content === identitySource),
      "DESKTOP_PROFILE_IDENTITY_STALE: export identity differs from the current product",
    );
  }
  return maps.length;
}

export const assertDesktopOffGraph = (root: string): Promise<number> =>
  assertDesktopGraph(root, "off");

export const assertDesktopDevLiveGraph = (root: string, identitySource: string): Promise<number> =>
  assertDesktopGraph(root, "desktop-dev-on", identitySource);
