import { createHash } from "node:crypto";
import { cpSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface DesktopProfileOwner {
  readonly id: string;
  readonly channel: string;
}

export type DesktopProfile =
  | (DesktopProfileOwner & { readonly kind: "off" })
  | (DesktopProfileOwner & { readonly kind: "desktop-dev-on"; readonly exportSha256: string });

function hasOnly(value: object, keys: readonly string[]): boolean {
  return (
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matchesOwner(value: Record<string, unknown>, owner: DesktopProfileOwner): boolean {
  return value.id === owner.id && value.channel === owner.channel;
}

function validLiveProfile(
  value: Record<string, unknown>,
): value is Record<string, unknown> & { exportSha256: string } {
  return (
    value.kind === "desktop-dev-on" &&
    hasOnly(value, ["kind", "id", "channel", "exportSha256"]) &&
    typeof value.exportSha256 === "string" &&
    /^[0-9a-f]{64}$/u.test(value.exportSha256)
  );
}

export function desktopOffProfile(owner: DesktopProfileOwner): DesktopProfile {
  return Object.freeze({ kind: "off", id: owner.id, channel: owner.channel });
}

/** Content identity catches mixed or stale exports; it is not a signature. */
export function desktopLiveProfile(
  root: string,
  owner: DesktopProfileOwner,
): Extract<DesktopProfile, { kind: "desktop-dev-on" }> {
  const hash = createHash("sha256");
  const files: string[] = [];
  function visit(directory: string, prefix: string): void {
    const entries = readdirSync(directory, { withFileTypes: true }).toSorted((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
      const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(path, relative);
      } else {
        if (!entry.isFile() || entry.isSymbolicLink()) {
          throw new TypeError("DESKTOP_PROFILE_INVALID");
        }
        const bytes = readFileSync(path);
        hash.update(`${Buffer.byteLength(relative)}:${relative}:${bytes.byteLength}:`);
        hash.update(bytes);
        files.push(relative);
      }
    }
  }
  visit(root, "");
  if (!files.includes("index.html")) {
    throw new TypeError("DESKTOP_PROFILE_INVALID");
  }
  return Object.freeze({
    kind: "desktop-dev-on",
    id: owner.id,
    channel: owner.channel,
    exportSha256: hash.digest("hex"),
  });
}

/** Reject unknown, stale or release live profiles before the Host opens a session. */
export function validateDesktopProfile(
  value: unknown,
  options: {
    readonly packaged: boolean;
    readonly owner: DesktopProfileOwner;
    readonly exportRoot?: string;
  },
): DesktopProfile {
  if (!isRecord(value)) {
    throw new TypeError("DESKTOP_PROFILE_INVALID");
  }
  if (!matchesOwner(value, options.owner)) {
    throw new TypeError("DESKTOP_PROFILE_INVALID");
  }
  if ("kind" in value && value.kind === "off" && hasOnly(value, ["kind", "id", "channel"])) {
    return desktopOffProfile(options.owner);
  }
  if (
    !validLiveProfile(value) ||
    options.packaged ||
    options.owner.channel !== "development" ||
    options.exportRoot === undefined ||
    desktopLiveProfile(options.exportRoot, options.owner).exportSha256 !== value.exportSha256
  ) {
    throw new TypeError("DESKTOP_PROFILE_INVALID");
  }
  return Object.freeze({
    kind: "desktop-dev-on",
    id: options.owner.id,
    channel: options.owner.channel,
    exportSha256: value.exportSha256,
  });
}

/** Serve only a private snapshot whose bytes match the selected build. */
export function openDesktopLiveSnapshot(
  value: unknown,
  options: {
    readonly packaged: boolean;
    readonly owner: DesktopProfileOwner;
    readonly sourceRoot: string;
  },
): { readonly root: string; readonly profile: DesktopProfile; readonly close: () => void } {
  if (options.packaged || options.owner.channel !== "development") {
    throw new TypeError("DESKTOP_PROFILE_INVALID");
  }
  const source = lstatSync(options.sourceRoot);
  if (!source.isDirectory() || source.isSymbolicLink()) {
    throw new TypeError("DESKTOP_PROFILE_INVALID");
  }
  const parent = mkdtempSync(join(tmpdir(), "frontend-desktop-live-"));
  const root = join(parent, "export");
  try {
    cpSync(options.sourceRoot, root, { recursive: true, errorOnExist: true, force: false });
    const copied = lstatSync(root);
    if (!copied.isDirectory() || copied.isSymbolicLink()) {
      throw new TypeError("DESKTOP_PROFILE_INVALID");
    }
    const profile = validateDesktopProfile(value, { ...options, exportRoot: root });
    if (profile.kind !== "desktop-dev-on") {
      throw new TypeError("DESKTOP_PROFILE_INVALID");
    }
    let closed = false;
    return Object.freeze({
      root,
      profile,
      close: () => {
        if (!closed) {
          rmSync(parent, { recursive: true, force: true });
          closed = true;
        }
      },
    });
  } catch (error) {
    rmSync(parent, { recursive: true, force: true });
    throw error;
  }
}
