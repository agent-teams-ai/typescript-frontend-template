import assert from "node:assert/strict";
import { mkdtemp, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  assertDesktopDevLiveGraph,
  assertDesktopOffGraph,
} from "../../scripts/desktop/off-graph.ts";

const map = (sources: string[], identity = "identity A") =>
  JSON.stringify({
    version: 3,
    sources,
    sourcesContent: sources.map((source) =>
      source.endsWith("/src/productIdentity.ts") ? identity : "",
    ),
    names: [],
    mappings: "",
  });

void test("desktop development graph requires the product live Host and rejects TEST entries", async () => {
  const directory = await mkdtemp(join(tmpdir(), "desktop-dev-graph-"));
  const bundle = join(directory, "index.js");
  const sourceMap = `${bundle}.map`;
  await writeFile(bundle, "bundle");
  await writeFile(
    join(directory, "index.html"),
    '<html><body><script src="/index.js" defer></script></body></html>',
  );
  await writeFile(sourceMap, map(["DocumentSession.ts"]));
  await assert.rejects(
    assertDesktopDevLiveGraph(directory, "identity A"),
    /lacks the selected product entry or Host/u,
  );
  await writeFile(
    join(directory, "unused.js.map"),
    map(["createDocumentApiDesktopLive.web.ts", "DocumentProductBrowser.web.ts"]),
  );
  await assert.rejects(
    assertDesktopDevLiveGraph(directory, "identity A"),
    /source map has no bundle/u,
  );
  await writeFile(join(directory, "unused.js"), "not referenced");
  await assert.rejects(
    assertDesktopDevLiveGraph(directory, "identity A"),
    /lacks the selected product entry or Host/u,
  );
  await writeFile(bundle, '"/unused.js"');
  await writeFile(
    join(directory, "unused.js.map"),
    map([
      "createDocumentApiDesktopLive.web.ts",
      "DocumentProductBrowser.web.ts",
      "apps/universal/src/productIdentity.ts",
    ]),
  );
  assert.equal(await assertDesktopDevLiveGraph(directory, "identity A"), 2);
  await writeFile(bundle, "bundle");
  await unlink(join(directory, "unused.js"));
  await unlink(join(directory, "unused.js.map"));
  await writeFile(
    sourceMap,
    map([
      "createDocumentApiDesktopLive.web.ts",
      "DocumentProductBrowser.web.ts",
      "apps/universal/src/productIdentity.ts",
    ]),
  );
  assert.equal(await assertDesktopDevLiveGraph(directory, "identity A"), 1);
  await assert.rejects(
    assertDesktopDevLiveGraph(directory, "identity B"),
    /DESKTOP_PROFILE_IDENTITY_STALE/u,
  );
  await writeFile(join(directory, "unused.html"), '<script src="/index.js" defer></script>');
  await assert.rejects(
    assertDesktopDevLiveGraph(directory, "identity A"),
    /must have one root page/u,
  );
  await unlink(join(directory, "unused.html"));
  await writeFile(
    sourceMap,
    map([
      "createDocumentApiDesktopLive.web.ts",
      "DocumentProductBrowser.web.ts",
      "DocumentLiveTestHost.web.ts",
    ]),
  );
  await assert.rejects(assertDesktopDevLiveGraph(directory, "identity A"), /contains TEST Host/u);
});

void test("desktop graph requires source maps and rejects live Host modules", async () => {
  const directory = await mkdtemp(join(tmpdir(), "desktop-off-graph-"));
  await assert.rejects(assertDesktopOffGraph(directory), /did not produce JavaScript bundles/u);
  await writeFile(join(directory, "index.js"), "bundle");
  await assert.rejects(assertDesktopOffGraph(directory), /lacks its source map/u);
  const path = join(directory, "index.js.map");
  await writeFile(path, map(["DocumentSession.ts"]));
  await writeFile(
    join(directory, "index.html"),
    '<html><body><script src="/index.js" defer></script></body></html>',
  );
  assert.equal(await assertDesktopOffGraph(directory), 1);
  const extra = join(directory, "extra.js");
  await writeFile(extra, "second bundle");
  await assert.rejects(assertDesktopOffGraph(directory), /lacks its source map/u);
  await writeFile(`${extra}.map`, map(["other.ts"]));
  assert.equal(await assertDesktopOffGraph(directory), 2);
  await writeFile(path, map(["DocumentBrowserHost.web.ts"]));
  await assert.rejects(assertDesktopOffGraph(directory), /contains live Host\/LMU/u);
  await writeFile(path, map(["node_modules/live-module-updates/index.js"]));
  await assert.rejects(assertDesktopOffGraph(directory), /contains live Host\/LMU/u);
  await writeFile(path, "{}");
  await assert.rejects(assertDesktopOffGraph(directory));
});

void test("package staging keeps the original maps but excludes them from the resource", async () => {
  const { stageDesktopWeb } = await import("../../scripts/desktop/package-web.ts");
  const { readFile } = await import("node:fs/promises");
  const directory = await mkdtemp(join(tmpdir(), "desktop-stage-"));
  const bundle = join(directory, "index.js");
  await writeFile(bundle, "bundle");
  await writeFile(`${bundle}.map`, map(["DocumentSession.ts"]));
  await writeFile(
    join(directory, "index.html"),
    '<html><body><script src="/index.js" defer></script></body></html>',
  );
  await writeFile(join(directory, "extra.MAP"), map(["DocumentSession.ts"]));
  const staged = await stageDesktopWeb(directory);
  assert.equal(await readFile(join(staged, "index.js"), "utf8"), "bundle");
  await assert.rejects(readFile(join(staged, "index.js.map")), { code: "ENOENT" });
  await assert.rejects(readFile(join(staged, "extra.MAP")), { code: "ENOENT" });
  assert.equal(await readFile(join(directory, "extra.MAP"), "utf8"), map(["DocumentSession.ts"]));
  assert.equal(await readFile(`${bundle}.map`, "utf8"), map(["DocumentSession.ts"]));
});

void test("desktop graph rejects unsupported executable formats and inline HTML scripts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "desktop-html-"));
  await writeFile(join(directory, "index.js"), "bundle");
  await writeFile(join(directory, "index.js.map"), map(["DocumentSession.ts"]));
  const html = join(directory, "index.html");
  const valid = '<html><body><script src="/index.js" defer></script></body></html>';
  await writeFile(html, valid);
  assert.equal(await assertDesktopOffGraph(directory), 1);
  await writeFile(html, "<html><body><script>run()</script></body></html>");
  await assert.rejects(assertDesktopOffGraph(directory), /inline scripts/u);
  await writeFile(
    html,
    '<html><body onload="run()"><script src="/index.js" defer></script></body></html>',
  );
  await assert.rejects(assertDesktopOffGraph(directory), /event handler/u);
  await writeFile(html, valid);
  await writeFile(join(directory, "extra.mjs"), "run()");
  await assert.rejects(assertDesktopOffGraph(directory), /Unsupported desktop executable format/u);
});

void test("desktop graph rejects cjs even with an otherwise valid export", async () => {
  const directory = await mkdtemp(join(tmpdir(), "desktop-cjs-"));
  await writeFile(join(directory, "index.js"), "bundle");
  await writeFile(join(directory, "index.js.map"), map(["DocumentSession.ts"]));
  await writeFile(
    join(directory, "index.html"),
    '<html><body><script src="/index.js" defer></script></body></html>',
  );
  await writeFile(join(directory, "extra.cjs"), "run()");
  await assert.rejects(assertDesktopOffGraph(directory), /Unsupported desktop executable format/u);
});
