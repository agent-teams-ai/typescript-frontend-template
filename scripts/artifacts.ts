import { mkdir, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { readFeatureProfile } from "./feature-profile.ts";
import { repositoryRoot, runPnpm } from "./command.ts";

function isRecord(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate);
}

export async function readObject(path: string): Promise<Record<string, unknown>> {
  const value: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isRecord(value)) {
    throw new Error(`Expected a JSON object: ${path}`);
  }
  return value;
}

export interface PackedPackage {
  readonly id: string;
  readonly name: string;
  readonly archive: string;
}

/** Native packing rewrites workspace/catalog declarations; no hand-built tarballs. */
export async function packPackages(
  destination: string,
  sourceRoot = repositoryRoot,
): Promise<readonly PackedPackage[]> {
  const packages: PackedPackage[] = [];
  const profile = await readFeatureProfile(sourceRoot);
  for (const module of profile.modules) {
    const root = join(sourceRoot, module.root);
    const manifest = await readObject(join(root, "package.json"));
    if (typeof manifest.name !== "string") {
      throw new Error(`Missing package identity: ${module.root}`);
    }
    const directory = join(destination, module.id);
    await mkdir(directory, { recursive: true });
    if ((await readdir(directory)).length !== 0) {
      throw new Error(`Pack destination must be empty: ${directory}`);
    }
    await runPnpm(["pack", "--pack-destination", directory], root);
    const archives = (await readdir(directory)).filter((name) => name.endsWith(".tgz"));
    const archive = archives[0];
    if (archives.length !== 1 || archive === undefined) {
      throw new Error(`Expected one native archive for ${module.id}.`);
    }
    packages.push({ id: module.id, name: manifest.name, archive: join(directory, archive) });
  }
  return packages;
}

/** Every delivered library must belong to an explicitly qualified installed profile. */
export function assertPackedConsumerCoverage(
  packages: readonly PackedPackage[],
  consumers: readonly (readonly PackedPackage[])[],
): void {
  const covered = new Set(consumers.flatMap((group) => group.map(({ id }) => id)));
  const missing = packages.filter(({ id }) => !covered.has(id)).map(({ id }) => id);
  if (missing.length > 0) {
    throw new Error(`Packed packages need an installed consumer: ${missing.join(", ")}`);
  }
}

export function packedPackage(packages: readonly PackedPackage[], id: string): PackedPackage {
  const result = packages.find((candidate) => candidate.id === id);
  if (result === undefined) {
    throw new Error(`Missing packed package: ${id}`);
  }
  return result;
}
