import assert from "node:assert/strict";
import type { RequestListener } from "node:http";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { runBrowserSmoke } from "./browser-run.ts";

const bundles = await Promise.all(
  ["0", "1"].map(async (flag) => {
    const result = await build({
      entryPoints: [
        fileURLToPath(
          new URL("../../apps/universal/tests/document-live-test-host-fixture.ts", import.meta.url),
        ),
      ],
      bundle: true,
      platform: "browser",
      format: "iife",
      target: "es2022",
      write: false,
      define: { "process.env.EXPO_PUBLIC_DOCUMENT_TEST_LIVE": JSON.stringify(flag) },
    });
    assert.equal(result.outputFiles.length, 1);
    const output = result.outputFiles[0];
    assert.ok(output !== undefined);
    return output.contents;
  }),
);
const host: RequestListener = (request, response) => {
  if (request.url === "/off.js" || request.url === "/on.js") {
    const bundle = bundles[request.url === "/off.js" ? 0 : 1];
    assert.ok(bundle !== undefined);
    response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
    response.end(bundle);
  } else if (request.url === "/off" || request.url === "/on") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(
      request.url === "/off"
        ? '<!doctype html><html lang="en"><script src="/off.js"></script></html>'
        : '<!doctype html><html lang="en"><script src="/on.js"></script></html>',
    );
  } else {
    response.writeHead(404).end();
  }
};
await runBrowserSmoke(
  "TEST web Host build gate and native BrowserAuthority",
  host,
  async ({ page, origin }) => {
    for (const mode of ["off", "on"] as const) {
      await page.goto(`${origin}/${mode}`);
      await page.waitForFunction(() => "documentLiveTestProbe" in globalThis);
      const actual = await page.evaluate(async () => {
        const probe = (globalThis as typeof globalThis & { documentLiveTestProbe: Promise<string> })
          .documentLiveTestProbe;
        return await Promise.race([
          probe,
          new Promise<never>((_resolve, reject) => {
            setTimeout(() => {
              reject(new Error("TEST web Host probe did not settle"));
            }, 30_000);
          }),
        ]);
      });
      assert.equal(
        actual,
        mode === "off"
          ? "off: no browser authority acquired"
          : "on: A retained, B saved, C refused, receipt reopened",
      );
    }
  },
);
