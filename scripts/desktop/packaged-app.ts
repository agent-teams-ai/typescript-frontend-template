import assert from "node:assert/strict";
import { lstat, readFile, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { repositoryRoot } from "../command.ts";
import { desktopPackageName, type ProductIdentity } from "./product-identity.ts";

// Playwright quotes the path on Windows. A final backslash escapes the closing quote.
export const desktopRoot = fileURLToPath(new URL("../../apps/desktop", import.meta.url));

export interface DesktopManifest {
  readonly dependencies: Readonly<Record<string, string>>;
  readonly devDependencies: { readonly electron: string };
}

export async function readDesktopManifest(): Promise<DesktopManifest> {
  const path = new URL("../../apps/desktop/package.json", import.meta.url);
  return JSON.parse(await readFile(path, "utf8")) as DesktopManifest;
}

/** pnpm's children live outside the direct-dependency archive; fail before packaging bytes. */
export async function assertDesktopDependencyClosure(
  manifest: DesktopManifest,
  root = desktopRoot,
): Promise<void> {
  for (const name of Object.keys(manifest.dependencies)) {
    const dependency = JSON.parse(
      await readFile(join(root, "node_modules", name, "package.json"), "utf8"),
    ) as Record<string, Record<string, unknown> | undefined>;
    const children = new Set([
      ...Object.keys(dependency.dependencies ?? {}),
      ...Object.keys(dependency.optionalDependencies ?? {}),
      // Electron is supplied by the host, not by an archived node_modules tree.
      ...Object.keys(dependency.peerDependencies ?? {}).filter((child) => child !== "electron"),
    ]);
    assert.equal(
      children.size,
      0,
      `DESKTOP_DEPENDENCY_CLOSURE: ${name} requires ${[...children].toSorted().join(", ")}; bundle the host before packaging`,
    );
  }
}

export function desktopPackageDirectory(
  output: string,
  identity: ProductIdentity,
  platform = process.platform,
  architecture = process.arch,
): string {
  return join(output, `${desktopPackageName(identity)}-${platform}-${architecture}`);
}

/** Even another build using the same ID is occupied; never infer ownership from a display name. */
export async function assertPackageDestinationAvailable(
  output: string,
  identity: ProductIdentity,
): Promise<void> {
  const destination = desktopPackageDirectory(output, identity);
  try {
    await lstat(destination);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return;
    }
    throw error;
  }
  throw new Error(`DESKTOP_OUTPUT_OCCUPIED: ${destination}; choose an empty destination`);
}

/** Resolves symbolic links in the existing part of a path that may not exist yet. */
async function resolveRealPath(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return join(await resolveRealPath(dirname(path)), basename(path));
    }
    throw error;
  }
}

function contains(directory: string, path: string): boolean {
  const steps = relative(directory, path);
  // Another Windows drive has no relative path, and a name such as "..out" is still inside.
  return steps !== ".." && !steps.startsWith(`..${sep}`) && !isAbsolute(steps);
}

/**
 * A macOS application contains symbolic links, which the source census refuses in the repository.
 * The packager also replaces its own directory, so the repository must not lie in the output either.
 */
export async function resolvePackageOutput(output: string): Promise<string> {
  assert.ok(isAbsolute(output), "Pass an absolute output directory.");
  const repository = await realpath(repositoryRoot);
  const path = await resolveRealPath(resolve(output));
  assert.ok(
    !contains(repository, path) && !contains(path, repository),
    "The packaged application and the repository must not contain each other.",
  );
  return path;
}
