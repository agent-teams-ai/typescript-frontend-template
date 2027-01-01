import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { repositoryRoot } from "../command.ts";
import { desktopOffProfile } from "../../apps/desktop/src/profile.ts";
import { assertDesktopDevLiveGraph } from "./off-graph.ts";
import { createDesktopLiveBuildProfile } from "./live-build-profile.ts";
import { desktopRoot } from "./packaged-app.ts";
import { assertReleaseIdentity, readProductIdentity } from "./product-identity.ts";

const identity = await readProductIdentity();
if (identity.channel !== "development") {
  assertReleaseIdentity(identity);
}
const source = join(repositoryRoot, "apps/universal/src/productIdentity.ts");
const bytes = `// Generated from product-identity.json. Do not edit.
// Run pnpm identity:build after editing that authority.
export const productIdentity = {
  id: ${JSON.stringify(identity.id)},
  channel: ${JSON.stringify(identity.channel)},
  name: ${JSON.stringify(identity.name)},
};
`;
const check = process.argv.includes("--check");
const live = process.argv.includes("--desktop-live");
assert.ok(!live || !check, "DESKTOP_PROFILE_INVALID: live build cannot be a check");
if (live) {
  assert.equal(
    identity.channel,
    "development",
    "DESKTOP_PROFILE_INVALID: live build requires development",
  );
}
if (check || live || process.argv.includes("--desktop")) {
  assert.equal(
    await readFile(source, "utf8"),
    bytes,
    "PRODUCT_IDENTITY_STALE: run pnpm identity:build",
  );
} else {
  await writeFile(source, bytes);
}
if (!check) {
  await mkdir(join(desktopRoot, "dist"), { recursive: true });
  const exportRoot = join(repositoryRoot, "apps/universal/dist/desktop-live-dev");
  const profile = live
    ? await createDesktopLiveBuildProfile(exportRoot, identity, (root) =>
        assertDesktopDevLiveGraph(root, bytes),
      )
    : desktopOffProfile(identity);
  const writeIdentity = () =>
    writeFile(join(desktopRoot, "dist/product-identity.json"), JSON.stringify(identity) + "\n");
  const writeProfile = () =>
    writeFile(join(desktopRoot, "dist/desktop-profile.json"), JSON.stringify(profile) + "\n");
  if (live) {
    await writeIdentity();
    await writeProfile();
  } else {
    await writeProfile();
    await writeIdentity();
  }
}
