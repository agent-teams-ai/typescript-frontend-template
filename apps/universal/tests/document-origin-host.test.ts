import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

void test("the selected Host refuses a foreign origin before accessing browser storage", async (t) => {
  const bundle = await build({
    entryPoints: [
      fileURLToPath(new URL("../composition/DocumentProductBrowser.web.ts", import.meta.url)),
    ],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  const output = bundle.outputFiles[0];
  assert.ok(bundle.outputFiles.length === 1 && output !== undefined);
  const loaded = (await import(
    `data:text/javascript;base64,${Buffer.from(output.contents).toString("base64")}`
  )) as {
    createProductBrowserDocument: (choice: "create", host: "web" | "desktop") => Promise<unknown>;
  };
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  t.after(() => {
    if (previousWindow === undefined) {
      Reflect.deleteProperty(globalThis, "window");
    } else {
      Object.defineProperty(globalThis, "window", previousWindow);
    }
    if (previousStorage === undefined) {
      Reflect.deleteProperty(globalThis, "indexedDB");
    } else {
      Object.defineProperty(globalThis, "indexedDB", previousStorage);
    }
  });
  let acquired = false;
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    get() {
      acquired = true;
      throw new Error("Storage must not be accessed");
    },
  });
  for (const [href, host] of [
    ["app://local/", "web"],
    ["https://example.com/", "desktop"],
    ["app://remote/", "desktop"],
  ] as const) {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { location: { href } },
    });
    await assert.rejects(loaded.createProductBrowserDocument("create", host), {
      code: "unsupported-origin",
    });
  }
  assert.equal(acquired, false);
});
