import assert from "node:assert/strict";
import { lstat, mkdtemp, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { repositoryRoot, runPnpm } from "../../scripts/command.ts";
import { assertCopyPath } from "../../scripts/copy-consumer.ts";
import { readProductIdentity } from "../../scripts/desktop/product-identity.ts";
import { sourceMapReferencesLiveHost } from "../browser/live-app-source-map.ts";
import { bundleControlLayout, bundleModeWitness } from "./bundle-overlay.ts";

const source = await realpath(repositoryRoot);
const parent = await mkdtemp(join(await realpath(tmpdir()), "frontend-native-graph-"));
const outside = relative(source, parent);
assert.ok(
  isAbsolute(outside) || outside.split(sep)[0] === "..",
  "TEST root must be outside source",
);
const copy = join(parent, "copy");
const environment: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (
    value !== undefined &&
    !key.startsWith("EXPO_PUBLIC_") &&
    key !== "EXPO_NO_CLIENT_ENV_VARS" &&
    key !== "DOCUMENT_WEB_BUILD"
  ) {
    environment[key] = value;
  }
}
Object.assign(environment, { EXPO_NO_DOTENV: "1", EXPO_OFFLINE: "1", EXPO_NO_TELEMETRY: "1" });
const run = (
  args: readonly string[],
  cwd: string,
  overrides: Readonly<Record<string, string>> = {},
) =>
  runPnpm(args, cwd, [0], { environment: { ...environment, ...overrides }, timeoutMs: 1_200_000 });
await run(["template:copy", "--", copy, "test-native-graph", "@test-native/"], source);
assert.equal(await realpath(copy), copy, "TEST copy must not be a symlink");
const metroConfig = join(copy, "apps/universal/metro.config.ts");
await assertCopyPath(copy, "apps/universal/metro.config.ts");
const originalConfig = await readFile(metroConfig, "utf8");
await writeFile(join(parent, "metro-before-witness.txt"), originalConfig, { flag: "wx" });
await writeFile(metroConfig, bundleModeWitness(originalConfig));

async function exportPlatform(
  platform: "ios" | "android",
  variant: "off" | "forced-web" | "forced-desktop" | "control",
) {
  const output = join(parent, `${platform}-${variant}`);
  const overrides =
    variant === "forced-web" || variant === "forced-desktop"
      ? {
          DOCUMENT_WEB_BUILD: variant === "forced-web" ? "web-on" : "desktop-dev-on",
          EXPO_PUBLIC_DOCUMENT_LIVE: "1",
        }
      : {};
  const result = await run(
    [
      "--dir",
      "apps/universal",
      "exec",
      "expo",
      "export",
      "--platform",
      platform,
      "--output-dir",
      output,
      "--source-maps",
      "--max-workers",
      "2",
    ],
    copy,
    overrides,
  );
  const mode = overrides.DOCUMENT_WEB_BUILD ?? "off";
  const channel = variant === "off" ? "development" : "stable";
  const publicFlag = overrides.EXPO_PUBLIC_DOCUMENT_LIVE ?? "absent";
  assert.ok(
    result.stdout.includes(`NATIVE_GRAPH_WITNESS:${mode}:${platform}:${channel}:${publicFlag}`),
    `${platform} ${variant} did not observe the expected Metro resolver inputs`,
  );
  const maps: string[] = [];
  async function visit(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        await visit(path);
      } else if (entry.isFile() && entry.name.endsWith(".map")) {
        maps.push(path);
      }
    }
  }
  await visit(output);
  assert.ok(maps.length > 0, `${platform} ${variant} has no source maps`);
  let found = false;
  for (const map of maps) {
    const content: unknown = JSON.parse(await readFile(map, "utf8"));
    const referenced = sourceMapReferencesLiveHost(content);
    found ||= referenced;
  }
  assert.equal(found, variant === "control", `${platform} ${variant} LMU graph control failed`);
  process.stdout.write(
    `${JSON.stringify({ platform, variant, output, maps: maps.length, found })}\n`,
  );
}
for (const platform of ["ios", "android"] as const) {
  await exportPlatform(platform, "off");
}
// A release identity and forged build/public flags must not pull the browser or
// desktop live Host into either native bundle. This is graph evidence only.
await assertCopyPath(copy, "product-identity.json");
const identity = await readProductIdentity(copy);
await writeFile(
  join(copy, "product-identity.json"),
  JSON.stringify({
    ...identity,
    channel: "stable",
    release: {
      desktopBundleId: "dev.invalid.nativetest",
      iosBundleIdentifier: "dev.invalid.nativetest",
      androidPackage: "dev.invalid.nativetest",
      urlScheme: "nativetest",
    },
  }) + "\n",
);
await run(["identity:build"], copy);
for (const platform of ["ios", "android"] as const) {
  await exportPlatform(platform, "forced-web");
  await exportPlatform(platform, "forced-desktop");
}
const layout = join(copy, "apps/universal/app/_layout.tsx");
await assertCopyPath(copy, "apps/universal/app/_layout.tsx");
assert.ok((await lstat(layout)).isFile(), "Synthetic layout must be a regular file");
const original = await readFile(layout, "utf8");
await writeFile(join(parent, "layout-before-control.txt"), original, { flag: "wx" });
await writeFile(layout, bundleControlLayout(original));
for (const platform of ["ios", "android"] as const) {
  await exportPlatform(platform, "control");
}
