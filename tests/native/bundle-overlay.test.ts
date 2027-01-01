import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transform } from "esbuild";
import { bundleControlLayout, bundleModeWitness } from "./bundle-overlay.ts";

void test("positive control adds a referenced portable LMU export only to synthetic layout", async () => {
  const original = await readFile(
    new URL("../../apps/universal/app/_layout.tsx", import.meta.url),
    "utf8",
  );
  const generated = bundleControlLayout(original);
  assert.match(generated, /live-module-updates\/resources/u);
  assert.match(generated, /typeof createResourcesPreparation/u);
  await transform(generated, { loader: "tsx" });
  assert.throws(() => bundleControlLayout(original.replace("    <ThemeProvider>", "")));
});

void test("mode witness observes the existing resolver only in the TEST overlay", async () => {
  const original = await readFile(
    new URL("../../apps/universal/metro.config.ts", import.meta.url),
    "utf8",
  );
  const generated = bundleModeWitness(original);
  assert.equal(generated.split("NATIVE_GRAPH_WITNESS:").length, 2);
  await transform(generated, { loader: "ts" });
  assert.throws(() => bundleModeWitness(generated), /witness already exists/u);
  assert.throws(() =>
    bundleModeWitness(original.replace("  const target = selectDocumentMetroModule({", "")),
  );
});
