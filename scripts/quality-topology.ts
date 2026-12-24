import { projectQualitySourceTopology } from "@agent-teams/feature-module-standard/quality-topology";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { readFeatureProfile } from "./feature-profile.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const sources = [
  "architecture/feature-module-standard.json",
  "architecture/foundation/quality-source-coverage.yaml",
];
const derivedFrom = await Promise.all(
  sources.map(async (path) => ({
    path,
    sha256: createHash("sha256")
      .update(await readFile(join(root, path)))
      .digest("hex"),
  })),
);
const profile = await readFeatureProfile();
const topology = projectQualitySourceTopology(profile.raw, profile.sourcePolicy);
// FMS emits application source roots, but only module manifests. These
// applications are independent workspaces and belong in the same census.
const packageRoots = [
  ...new Set([...topology.packageRoots, ...profile.applicationRoots]),
].toSorted();
const bytes = `${JSON.stringify({ ...topology, packageRoots, derivedFrom }, null, 2)}\n`;
const target = join(root, "architecture/foundation/quality-source-topology.json");
if (process.argv.length !== 3 || !["--check", "--write"].includes(process.argv[2] ?? "")) {
  throw new Error("Usage: pnpm quality:topology:check | pnpm quality:topology:write");
}
if (process.argv[2] === "--write") {
  await writeFile(target, bytes);
} else if ((await readFile(target, "utf8")) !== bytes) {
  throw new Error(
    "Quality topology is stale. Run pnpm quality:topology:write and review the diff.",
  );
}
