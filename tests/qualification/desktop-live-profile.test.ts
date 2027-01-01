import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  desktopLiveProfile,
  desktopOffProfile,
  openDesktopLiveSnapshot,
  validateDesktopProfile,
} from "../../apps/desktop/src/profile.ts";
import { createDesktopLiveBuildProfile } from "../../scripts/desktop/live-build-profile.ts";

void test("desktop live profile binds the whole export and rejects release or stale bytes", (t) => {
  const root = mkdtempSync(join(tmpdir(), "desktop-profile-"));
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  mkdirSync(join(root, "assets"));
  writeFileSync(join(root, "index.html"), "<html>live build</html>");
  writeFileSync(join(root, "assets", "app.js"), "live code");
  const owner = { id: "example", channel: "development" };
  const live = desktopLiveProfile(root, owner);
  const allowed = { packaged: false, owner, exportRoot: root };
  assert.deepEqual(validateDesktopProfile(live, allowed), live);
  const snapshot = openDesktopLiveSnapshot(live, { packaged: false, owner, sourceRoot: root });
  t.after(() => {
    snapshot.close();
  });
  assert.notEqual(snapshot.root, root);
  const releaseOwner = { id: "example", channel: "stable" };
  assert.deepEqual(
    validateDesktopProfile(desktopOffProfile(releaseOwner), {
      packaged: true,
      owner: releaseOwner,
    }),
    desktopOffProfile(releaseOwner),
  );
  for (const options of [
    { ...allowed, packaged: true },
    { ...allowed, owner: { ...owner, channel: "preview" } },
    { ...allowed, owner: { ...owner, channel: "stable" } },
    { packaged: false, owner },
  ]) {
    assert.throws(() => validateDesktopProfile(live, options), /DESKTOP_PROFILE_INVALID/u);
  }
  for (const value of [
    null,
    {},
    { kind: "unknown" },
    { ...desktopOffProfile(owner), extra: true },
    desktopOffProfile({ ...owner, id: "another-product" }),
    { ...live, extra: true },
    { ...live, exportSha256: "invalid" },
    Object.assign(Object.create({ kind: "off" }), { extra: true }),
  ]) {
    assert.throws(() => validateDesktopProfile(value, allowed), /DESKTOP_PROFILE_INVALID/u);
  }
  writeFileSync(join(root, "assets", "app.js"), "different code");
  assert.throws(() => validateDesktopProfile(live, allowed), /DESKTOP_PROFILE_INVALID/u);
  assert.throws(
    () => openDesktopLiveSnapshot(live, { packaged: false, owner, sourceRoot: root }),
    /DESKTOP_PROFILE_INVALID/u,
  );
  assert.equal(readFileSync(join(snapshot.root, "assets", "app.js"), "utf8"), "live code");
  assert.deepEqual(validateDesktopProfile(live, { ...allowed, exportRoot: snapshot.root }), live);
  snapshot.close();
  snapshot.close();
  assert.equal(existsSync(snapshot.root), false);
  assert.equal(existsSync(root), true);
});

void test("a concurrent export change cannot be certified by an earlier graph inspection", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "desktop-build-profile-"));
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  writeFileSync(join(root, "index.html"), "first export");
  const owner = { id: "example", channel: "development" };
  let inspected = false;
  await assert.rejects(
    createDesktopLiveBuildProfile(root, owner, async (snapshot) => {
      inspected = true;
      assert.equal(readFileSync(join(snapshot, "index.html"), "utf8"), "first export");
      writeFileSync(join(root, "index.html"), "replacement export");
      await Promise.resolve();
      assert.equal(readFileSync(join(snapshot, "index.html"), "utf8"), "first export");
    }),
    /DESKTOP_PROFILE_CHANGED/u,
  );
  assert.equal(inspected, true);
});
