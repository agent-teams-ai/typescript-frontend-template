import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { repositoryRoot, runNode } from "../../scripts/command.ts";
import {
  assertDesktopDependencyClosure,
  assertPackageDestinationAvailable,
  desktopPackageDirectory,
  desktopRoot,
} from "../../scripts/desktop/packaged-app.ts";
import {
  assertReleaseIdentity,
  parseProductIdentity,
  type ProductIdentity,
} from "../../scripts/desktop/product-identity.ts";

const identity: ProductIdentity = {
  id: "first-product",
  channel: "stable",
  name: "A display name",
  release: {
    desktopBundleId: "dev.company.first",
    iosBundleIdentifier: "dev.company.first",
    androidPackage: "dev.company.first",
    urlScheme: "first-product",
  },
};

await test("the quoted Electron app argument has no trailing path separator", () => {
  assert.equal(desktopRoot, join(repositoryRoot, "apps", "desktop"));
});

await test("packaging refuses indirect runtime dependencies before writing an archive", async () => {
  const root = await mkdtemp(join(tmpdir(), "desktop-closure-"));
  try {
    const directory = join(root, "node_modules/fixture");
    await mkdir(directory, { recursive: true });
    const manifest = {
      dependencies: { fixture: "1.0.0" },
      devDependencies: { electron: "45.8.2" },
    };
    await writeFile(
      join(directory, "package.json"),
      '{"name":"fixture","peerDependencies":{"electron":"*"}}',
    );
    await assertDesktopDependencyClosure(manifest, root);
    for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      const bytes = JSON.stringify({ name: "fixture", [field]: { child: "1.0.0" } });
      await writeFile(join(directory, "package.json"), bytes);
      await assert.rejects(
        assertDesktopDependencyClosure(manifest, root),
        /DESKTOP_DEPENDENCY_CLOSURE: fixture requires child; bundle the host/u,
      );
      assert.equal(await readFile(join(directory, "package.json"), "utf8"), bytes);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test("products and channels share an output parent, but duplicate destinations never overwrite", async () => {
  const root = await mkdtemp(join(tmpdir(), "desktop-output-"));
  try {
    const occupied = desktopPackageDirectory(root, identity);
    await mkdir(occupied);
    const marker = join(occupied, "foreign-marker.txt");
    await writeFile(marker, "must survive");
    await assert.rejects(
      assertPackageDestinationAvailable(root, identity),
      /DESKTOP_OUTPUT_OCCUPIED/u,
    );
    await assert.rejects(
      assertPackageDestinationAvailable(root, { ...identity, name: "Rebranded" }),
      /DESKTOP_OUTPUT_OCCUPIED/u,
    );
    await assertPackageDestinationAvailable(root, { ...identity, id: "second-product" });
    await assertPackageDestinationAvailable(root, { ...identity, channel: "preview" });
    assert.equal(await readFile(marker, "utf8"), "must survive");
    const linked = { ...identity, id: "linked-product" };
    await symlink(occupied, desktopPackageDirectory(root, linked), "junction");
    await assert.rejects(
      assertPackageDestinationAvailable(root, linked),
      /DESKTOP_OUTPUT_OCCUPIED/u,
    );
    assert.equal(await readFile(marker, "utf8"), "must survive");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test("release checks reject sample IDs and profile traversal while allowing independent branding", () => {
  assertReleaseIdentity(parseProductIdentity(identity));
  assertReleaseIdentity(parseProductIdentity({ ...identity, name: "A new label" }));
  assert.throws(
    () => parseProductIdentity({ ...identity, id: "../foreign" }),
    /PRODUCT_IDENTITY_INVALID/u,
  );
  assert.throws(
    () => parseProductIdentity({ ...identity, channel: "../stable" }),
    /PRODUCT_IDENTITY_INVALID/u,
  );
  for (const id of ["con", "prn", "aux", "nul", "com1", "com9", "lpt1", "lpt9"]) {
    assert.throws(
      () => parseProductIdentity({ ...identity, id }),
      /PRODUCT_IDENTITY_INVALID: product ID is a reserved Windows path/u,
    );
  }
  parseProductIdentity({ ...identity, id: "con-product" });
  assert.throws(() => {
    assertReleaseIdentity({ ...identity, channel: "development" });
  }, /RELEASE_IDENTITY_SAMPLE/u);
  assert.throws(() => {
    assertReleaseIdentity({ ...identity, id: "typescript-frontend-template" });
  }, /RELEASE_IDENTITY_SAMPLE/u);
  for (const key of ["desktopBundleId", "iosBundleIdentifier", "androidPackage", "urlScheme"]) {
    assert.throws(() => {
      assertReleaseIdentity({
        ...identity,
        release: {
          ...identity.release,
          [key]: key === "urlScheme" ? "example-product" : "org.example.product",
        },
      });
    }, /RELEASE_IDENTITY_SAMPLE/u);
  }
});

await test("native config and direct packaging enforce the same release contract before output effects", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "identity-entrypoints-"));
  const fixture = join(temporary, "repository");
  const output = join(temporary, "output");
  const authority = join(repositoryRoot, "product-identity.json");
  const original = await readFile(authority);
  try {
    for (const directory of [
      "scripts/desktop",
      "apps/universal",
      "apps/desktop/dist",
      "apps/desktop/src",
      "apps/desktop/node_modules/fixture",
    ]) {
      await mkdir(join(fixture, directory), { recursive: true });
    }
    await mkdir(output);
    await writeFile(join(output, "foreign-marker.txt"), "must survive");
    await writeFile(
      join(fixture, "package.json"),
      '{"name":"identity-probe","type":"module","private":true}',
    );
    const desktopManifest = JSON.parse(
      await readFile(join(repositoryRoot, "apps/desktop/package.json"), "utf8"),
    ) as { name: string; exports: Record<string, string> };
    const [scope, name] = desktopManifest.name.split("/");
    assert.ok(typeof scope === "string" && scope.startsWith("@"));
    assert.ok(typeof name === "string" && name.length > 0);
    await mkdir(join(fixture, "node_modules", scope), { recursive: true });
    await symlink(
      join(fixture, "apps/desktop"),
      join(fixture, "node_modules", scope, name),
      "junction",
    );
    await symlink(
      join(repositoryRoot, "node_modules/@electron"),
      join(fixture, "node_modules/@electron"),
      "junction",
    );
    await symlink(
      join(repositoryRoot, "node_modules/node-or-bun"),
      join(fixture, "node_modules/node-or-bun"),
      "junction",
    );
    await symlink(
      join(repositoryRoot, "apps/universal/node_modules"),
      join(fixture, "apps/universal/node_modules"),
      "junction",
    );
    for (const path of [
      "scripts/command.ts",
      "scripts/desktop/product-identity.ts",
      "scripts/desktop/packaged-app.ts",
      "scripts/desktop/off-graph.ts",
      "scripts/desktop/package-web.ts",
      "scripts/desktop/export-source-map.ts",
      "scripts/desktop/package-desktop.ts",
      "apps/desktop/src/profile.ts",
      "apps/universal/app.config.ts",
      "apps/universal/package.json",
    ]) {
      await cp(join(repositoryRoot, path), join(fixture, path));
    }
    await writeFile(
      join(fixture, "apps/desktop/package.json"),
      JSON.stringify({
        ...desktopManifest,
        type: "module",
        dependencies: { fixture: "1.0.0" },
        devDependencies: { electron: "45.8.2" },
      }),
    );
    await writeFile(
      join(fixture, "apps/desktop/node_modules/fixture/package.json"),
      '{"name":"fixture","dependencies":{"child":"1.0.0"}}',
    );
    const config = async (code: number) =>
      runNode(
        [
          join(repositoryRoot, "apps/universal/node_modules/expo/bin/cli"),
          "config",
          join(fixture, "apps/universal"),
          "--type",
          "public",
          "--json",
        ],
        fixture,
        [code],
      );
    const packageApp = async () =>
      runNode([join(fixture, "scripts/desktop/package-desktop.ts"), output], fixture, [1]);
    for (const channel of ["preview", "stable"] as const) {
      for (const candidate of [
        { ...identity, channel, id: "typescript-frontend-template" },
        {
          ...identity,
          channel,
          release: { ...identity.release, iosBundleIdentifier: "org.example.product" },
        },
      ]) {
        await writeFile(join(fixture, "product-identity.json"), JSON.stringify(candidate));
        // A release refusal must precede even reading compiled bytes or dependency resolution.
        await writeFile(
          join(fixture, "apps/desktop/dist/product-identity.json"),
          "not compiled metadata",
        );
        assert.match((await config(1)).stderr, /RELEASE_IDENTITY_SAMPLE/u);
        assert.match((await packageApp()).stderr, /RELEASE_IDENTITY_SAMPLE/u);
      }
      const candidate = { ...identity, channel };
      await writeFile(join(fixture, "product-identity.json"), JSON.stringify(candidate));
      await writeFile(
        join(fixture, "apps/desktop/dist/product-identity.json"),
        JSON.stringify(candidate),
      );
      await writeFile(
        join(fixture, "apps/desktop/dist/desktop-profile.json"),
        JSON.stringify({ kind: "off", id: candidate.id, channel: candidate.channel }),
      );
      const native = JSON.parse((await config(0)).stdout) as {
        ios: { bundleIdentifier: string };
        android: { package: string };
        scheme: string;
      };
      const suffix = channel === "stable" ? "" : ".preview";
      assert.equal(native.ios.bundleIdentifier, `dev.company.first${suffix}`);
      assert.equal(native.android.package, `dev.company.first${suffix}`);
      assert.equal(native.scheme, channel === "stable" ? "first-product" : "first-product-preview");
      assert.match(
        (await packageApp()).stderr,
        /DESKTOP_DEPENDENCY_CLOSURE: fixture requires child/u,
      );
    }
    assert.deepEqual(await readdir(output), ["foreign-marker.txt"]);
    assert.equal(await readFile(join(output, "foreign-marker.txt"), "utf8"), "must survive");
    assert.deepEqual(await readFile(authority), original);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
