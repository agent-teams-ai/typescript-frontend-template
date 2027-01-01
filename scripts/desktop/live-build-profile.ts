import assert from "node:assert/strict";
import { cp, lstat, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desktopLiveProfile, type DesktopProfileOwner } from "../../apps/desktop/src/profile.ts";

/** Inspect and hash the same private copy; a changed source must be rebuilt. */
export async function createDesktopLiveBuildProfile(
  root: string,
  owner: DesktopProfileOwner,
  inspect: (root: string) => Promise<unknown>,
) {
  const entry = await lstat(root);
  assert.ok(entry.isDirectory() && !entry.isSymbolicLink(), "DESKTOP_PROFILE_INVALID");
  const parent = await mkdtemp(join(tmpdir(), "frontend-desktop-build-"));
  const snapshot = join(parent, "export");
  try {
    await cp(root, snapshot, { recursive: true, errorOnExist: true, force: false });
    const copied = await lstat(snapshot);
    assert.ok(copied.isDirectory() && !copied.isSymbolicLink(), "DESKTOP_PROFILE_INVALID");
    await inspect(snapshot);
    const result = desktopLiveProfile(snapshot, owner);
    assert.deepEqual(desktopLiveProfile(root, owner), result, "DESKTOP_PROFILE_CHANGED");
    return result;
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
}
