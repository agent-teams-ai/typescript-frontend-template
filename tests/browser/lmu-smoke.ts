import assert from "node:assert/strict";
import type { RequestListener } from "node:http";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { runBrowserSmoke } from "./browser-run.ts";

const args = process.argv.slice(2);
assert.ok(args.every((engine) => engine === "chromium"));
const bundle = await build({
  entryPoints: [fileURLToPath(new URL("./lmu-fixture.ts", import.meta.url))],
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2022",
  write: false,
});
assert.equal(bundle.outputFiles.length, 1);
const javascript = bundle.outputFiles[0];
assert.ok(javascript !== undefined);

const host: RequestListener = (request, response) => {
  if (request.url === "/lmu-fixture.js") {
    response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
    response.end(javascript.contents);
  } else if (request.url === "/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end('<!doctype html><html lang="en"><script src="/lmu-fixture.js"></script></html>');
  } else {
    response.writeHead(404).end();
  }
};

await runBrowserSmoke(
  "native browser LMU publication and generation custody",
  host,
  async ({ page, origin }) => {
    await page.goto(origin);
    await page.waitForFunction(() => "frontendLmuProbe" in globalThis);
    const outcome = await page.evaluate(async () => {
      const probe = (globalThis as typeof globalThis & { frontendLmuProbe: Promise<string> })
        .frontendLmuProbe;
      return await Promise.race([
        probe,
        new Promise<never>((_resolve, reject) => {
          setTimeout(() => {
            reject(new Error("The LMU browser probe did not settle"));
          }, 30_000);
        }),
      ]);
    });
    assert.equal(
      outcome,
      "A retained, B published, store preserved, original receipt recorded, lock released",
    );
  },
);
