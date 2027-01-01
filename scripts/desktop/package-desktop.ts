import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { packager } from "@electron/packager";
import { validateDesktopProfile } from "../../apps/desktop/src/profile.ts";
import { runNative } from "../command.ts";
import { stageDesktopWeb } from "./package-web.ts";
import {
  assertDesktopDependencyClosure,
  assertPackageDestinationAvailable,
  desktopRoot,
  readDesktopManifest,
  resolvePackageOutput,
} from "./packaged-app.ts";
import {
  assertReleaseIdentity,
  desktopPackageName,
  readProductIdentity,
} from "./product-identity.ts";

const output = await resolvePackageOutput(process.argv[2] ?? "");
const manifest = await readDesktopManifest();
const identity = await readProductIdentity();
if (identity.channel !== "development") {
  assertReleaseIdentity(identity);
}
assert.deepEqual(
  JSON.parse(await readFile(join(desktopRoot, "dist/product-identity.json"), "utf8")),
  identity,
  "PRODUCT_IDENTITY_STALE: rebuild the desktop host before packaging",
);
const profile: unknown = JSON.parse(
  await readFile(join(desktopRoot, "dist/desktop-profile.json"), "utf8"),
);
assert.equal(
  validateDesktopProfile(profile, { packaged: true, owner: identity }).kind,
  "off",
  "DESKTOP_PROFILE_INVALID: packaged builds must disable live replacement",
);
await assertDesktopDependencyClosure(manifest);
await assertPackageDestinationAvailable(output, identity);
const desktopWeb = await stageDesktopWeb(
  fileURLToPath(new URL("../../apps/universal/dist/desktop", import.meta.url)),
);
/**
 * Only the manifest, the compiled host and its direct dependencies belong to the archive. A package
 * with dependencies of its own needs a bundled host, because pnpm keeps those outside this tree.
 */
const archived = ["package.json", "dist"].concat(
  Object.keys(manifest.dependencies).map((name) => `node_modules/${name}`),
);
const belongs = (path: string) =>
  archived.some(
    (entry) => `${path}/`.startsWith(`/${entry}/`) || `/${entry}/`.startsWith(`${path}/`),
  );

const [application] = await packager({
  dir: desktopRoot,
  out: output,
  name: desktopPackageName(identity),
  appBundleId: `${identity.channel === "development" ? `org.example.${identity.id}` : identity.release.desktopBundleId}${identity.channel === "stable" ? "" : `.${identity.channel}`}`,
  // Packager overwrites extendInfo with the executable name. Brand the renamed bundle
  // before signing, leaving its stable directory and executable names intact.
  afterCopyExtraResources: [
    async ({ buildPath, platform }) => {
      if (platform === "darwin" || platform === "mas") {
        await runNative("/usr/bin/plutil", [
          "-replace",
          "CFBundleDisplayName",
          "-string",
          identity.name,
          join(buildPath, `${desktopPackageName(identity)}.app`, "Contents/Info.plist"),
        ]);
      }
    },
  ],
  overwrite: false,
  asar: true,
  // The list above already selects the runtime dependencies.
  prune: false,
  electronVersion: manifest.devDependencies.electron,
  ignore: (path) => !belongs(path),
  extraResource: [desktopWeb],
});
assert.ok(
  application !== undefined && application.length > 0,
  "DESKTOP_OUTPUT_OCCUPIED: the packager did not produce an application",
);
console.log(`Unsigned local application: ${application}`);
