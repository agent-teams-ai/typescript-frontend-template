import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron } from "playwright";
import { desktopOffProfile } from "../../apps/desktop/src/profile.ts";
import { repositoryRoot } from "../../scripts/command.ts";
import { prepareConsumerIdentity } from "../../scripts/copy-consumer.ts";
import { desktopRoot, readDesktopManifest } from "../../scripts/desktop/packaged-app.ts";
import type { ProductIdentity } from "../../scripts/desktop/product-identity.ts";
import { selectDesktopTarget } from "./desktop-target.ts";

// Real host bytes, a shared isolated appData directory, and non-secret markers. Nothing starts
// against the operator's product profile; the fixture sets appData before importing the host.
const temporary = await mkdtemp(join(await realpath(tmpdir()), "desktop-products-"));
const appData = join(temporary, "app-data");
const target = await selectDesktopTarget();
const sourceIdentity = await readFile(join(repositoryRoot, "product-identity.json"), "utf8");
await mkdir(appData);

async function writeFixtureIdentity(root: string, identity: ProductIdentity): Promise<void> {
  await writeFile(join(root, "dist/product-identity.json"), JSON.stringify(identity));
  await writeFile(
    join(root, "dist/desktop-profile.json"),
    JSON.stringify(desktopOffProfile(identity)),
  );
}

async function product(id: string): Promise<string> {
  const root = join(temporary, id, "apps/desktop");
  await mkdir(root, { recursive: true });
  await cp(join(desktopRoot, "dist"), join(root, "dist"), { recursive: true });
  // A junction to pnpm's node_modules can cross Windows drives and break its inner links.
  // Copy the installed runtime packages and web output into each independent product.
  const manifest = await readDesktopManifest();
  for (const name of Object.keys(manifest.dependencies)) {
    const dependency = join("node_modules", name);
    await cp(join(desktopRoot, dependency), join(root, dependency), {
      recursive: true,
      dereference: true,
    });
  }
  await cp(
    join(repositoryRoot, "apps/universal/dist/desktop"),
    join(temporary, id, "apps/universal/dist/desktop"),
    { recursive: true },
  );
  const rewrite = await prepareConsumerIdentity(repositoryRoot, id, `@${id}/`, () => true);
  await writeFixtureIdentity(
    root,
    JSON.parse(rewrite(sourceIdentity, "product-identity.json")) as ProductIdentity,
  );
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ type: "module", main: "bootstrap.cjs" }),
  );
  await writeFile(
    join(root, "bootstrap.cjs"),
    `const { app } = require("electron");\napp.setPath("appData", ${JSON.stringify(appData)});\nimport("./dist/main.js").catch(error => { console.error(error); app.exit(1); });\n`,
  );
  return root;
}

async function launch(root: string) {
  const application = await electron.launch({ ...target, args: [root], cwd: temporary });
  try {
    await application.firstWindow();
    const paths = await application.evaluate(({ app }) => ({
      userData: app.getPath("userData"),
      sessionData: app.getPath("sessionData"),
      name: app.getName(),
    }));
    return { application, paths };
  } catch (error) {
    await application.close();
    throw error;
  }
}

async function marker(
  paths: { readonly userData: string; readonly sessionData: string },
  value: string,
) {
  for (const directory of [paths.userData, paths.sessionData]) {
    await writeFile(join(directory, "isolation-marker.txt"), value);
  }
}

async function assertMarker(
  paths: { readonly userData: string; readonly sessionData: string },
  value: string,
) {
  for (const directory of [paths.userData, paths.sessionData]) {
    assert.equal(await readFile(join(directory, "isolation-marker.txt"), "utf8"), value);
  }
}

try {
  const firstRoot = await product("isolation-first");
  const secondRoot = await product("isolation-second");
  const first = await launch(firstRoot);
  try {
    const second = await launch(secondRoot);
    try {
      assert.equal(
        first.paths.userData,
        join(appData, "frontend-products/isolation-first/development"),
      );
      assert.equal(first.paths.sessionData, join(first.paths.userData, "sessions"));
      assert.equal(
        second.paths.userData,
        join(appData, "frontend-products/isolation-second/development"),
      );
      assert.equal(second.paths.sessionData, join(second.paths.userData, "sessions"));
      assert.notEqual(first.paths.name, second.paths.name);
      await marker(first.paths, "only first");
      await marker(second.paths, "only second");
    } finally {
      await second.application.close();
    }
  } finally {
    await first.application.close();
  }
  const identityPath = join(firstRoot, "dist/product-identity.json");
  const identity = JSON.parse(await readFile(identityPath, "utf8")) as ProductIdentity;
  await writeFixtureIdentity(firstRoot, { ...identity, name: "A rebrand independent of its ID" });
  const reopenedFirst = await launch(firstRoot);
  try {
    const reopenedSecond = await launch(secondRoot);
    try {
      assert.equal(reopenedFirst.paths.name, "A rebrand independent of its ID");
      await assertMarker(reopenedFirst.paths, "only first");
      await assertMarker(reopenedSecond.paths, "only second");
    } finally {
      await reopenedSecond.application.close();
    }
  } finally {
    await reopenedFirst.application.close();
  }
  const channelRoots = { stable: firstRoot, preview: await product("isolation-preview-build") };
  for (const channel of ["stable", "preview"] as const) {
    await writeFixtureIdentity(channelRoots[channel], { ...identity, channel });
  }
  const stable = await launch(channelRoots.stable);
  try {
    const preview = await launch(channelRoots.preview);
    try {
      for (const [channel, installed] of [
        ["stable", stable],
        ["preview", preview],
      ] as const) {
        assert.equal(
          installed.paths.userData,
          join(appData, "frontend-products/isolation-first", channel),
        );
        assert.equal(installed.paths.sessionData, join(installed.paths.userData, "sessions"));
        await assert.rejects(readFile(join(installed.paths.userData, "isolation-marker.txt")), {
          code: "ENOENT",
        });
        await marker(installed.paths, `only ${channel}`);
      }
    } finally {
      await preview.application.close();
    }
  } finally {
    await stable.application.close();
  }
  for (const channel of ["stable", "preview"] as const) {
    const installed = await launch(channelRoots[channel]);
    try {
      await assertMarker(installed.paths, `only ${channel}`);
    } finally {
      await installed.application.close();
    }
  }
  console.log(
    `PASS (${process.platform}): copied products, rebrand, stable/preview and both profile paths survive isolated restarts`,
  );
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 5 });
}
