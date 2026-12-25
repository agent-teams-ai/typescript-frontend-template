import assert from "node:assert/strict";
import { readFile, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { repositoryRoot } from "../command.ts";

export const desktopRoot = fileURLToPath(new URL("../../apps/desktop/", import.meta.url));

export interface DesktopManifest {
  readonly productName: string;
  readonly dependencies: Readonly<Record<string, string>>;
  readonly devDependencies: { readonly electron: string };
}

export async function readDesktopManifest(): Promise<DesktopManifest> {
  const path = new URL("../../apps/desktop/package.json", import.meta.url);
  return JSON.parse(await readFile(path, "utf8")) as DesktopManifest;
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
