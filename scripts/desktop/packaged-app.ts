import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { repositoryRoot } from "../command.ts";

export const desktopRoot = fileURLToPath(new URL("../../apps/desktop/", import.meta.url));

export interface DesktopManifest {
  readonly productName: string;
  readonly devDependencies: { readonly electron: string };
}

export async function readDesktopManifest(): Promise<DesktopManifest> {
  const path = new URL("../../apps/desktop/package.json", import.meta.url);
  return JSON.parse(await readFile(path, "utf8")) as DesktopManifest;
}

/** A macOS application contains symbolic links, which the source census refuses in the repository. */
export function assertPackageOutput(output: string | undefined): string {
  assert.ok(output !== undefined && isAbsolute(output), "Pass an absolute output directory.");
  assert.ok(
    relative(repositoryRoot, output).startsWith(".."),
    "The packaged application must stay outside the repository.",
  );
  return output;
}
