import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isWithin, type LayerRole, type Republication } from "@agent-teams/feature-module-standard";
import {
  checkFeatureModuleOnDisk,
  type NodeCheckConfig,
} from "@agent-teams/feature-module-standard/node";
import { repositoryRoot } from "./command.ts";

function isRecord(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate);
}

function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error("Expected an object in the repository-owned FMS profile.");
  }
  return value;
}

function text(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Expected nonempty text in the repository-owned FMS profile.");
  }
  return value;
}

function items(value: unknown): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new Error("Expected a list in the repository-owned FMS profile.");
  }
  return value;
}

function paths(value: unknown): readonly string[] {
  return items(value).map(text);
}

function knownFields(value: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new Error(`Unsupported FMS profile fields: ${unknown.join(", ")}`);
  }
}

function role(value: unknown): LayerRole {
  switch (value) {
    case "domain":
    case "application":
    case "contracts":
    case "adapters":
    case "composition":
    case "testing":
      return value;
    default:
      throw new Error(`Unknown adopted FMS role: ${String(value)}`);
  }
}

function republication(value: unknown): Republication {
  const edge = record(value);
  knownFields(edge, ["from", "to", "surface"]);
  if (edge.surface !== "public" && edge.surface !== "composition-contract") {
    throw new Error("Expected a native FMS republication surface.");
  }
  return { from: text(edge.from), to: text(edge.to), surface: edge.surface };
}

/** Decode only the fields consumed by native APIs; FMS retains all rule ownership. */
export async function readFeatureProfile(consumerRoot = repositoryRoot) {
  const raw: unknown = JSON.parse(
    await readFile(join(consumerRoot, "architecture/feature-module-standard.json"), "utf8"),
  );
  const profile = record(raw);
  const standard = record(profile.standard);
  const topology = record(profile.topology);
  return {
    raw,
    applicationRoots: paths(profile.applicationRoots),
    standard: {
      id: text(standard.id),
      version: text(standard.version),
      digest: text(standard.digest),
    },
    sourcePolicy: text(topology.sourcePolicy),
    modules: items(profile.modules).map((value) => {
      const module = record(value);
      knownFields(module, [
        "id",
        "role",
        "root",
        "sourceRoot",
        "features",
        "testRoots",
        "generatedRoots",
        "publicApi",
        "internalApi",
        "compositionContract",
        "compositionSurfaces",
        "testing",
        "moduleComposition",
        "featuresRoots",
        "mappedFiles",
        "useEdges",
        "republications",
        "featureTests",
      ]);
      if (module.useEdges === undefined) {
        throw new Error("Every FMS module must declare useEdges, including an empty graph.");
      }
      const testRoots = paths(module.testRoots);
      if (testRoots.length > 0 && module.featureTests === undefined) {
        throw new Error("Modules with testRoots must explicitly select their native featureTests.");
      }
      const featureTests =
        module.featureTests === undefined ? { testRoots: [] } : record(module.featureTests);
      knownFields(featureTests, ["testRoots", "testFeaturesRoot"]);
      const featureTestRoots = paths(featureTests.testRoots);
      if (
        featureTestRoots.some((root) => !testRoots.some((declared) => isWithin(root, declared)))
      ) {
        throw new Error(
          "Native featureTests.testRoots must belong to the module testRoots census.",
        );
      }
      return {
        id: text(module.id),
        root: text(module.root),
        sourceRoot: text(module.sourceRoot),
        publicApi: paths(module.publicApi),
        internalApi: paths(module.internalApi ?? []),
        compositionContract: paths(module.compositionContract ?? []),
        compositionSurfaces: paths(module.compositionSurfaces),
        testing: paths(module.testing ?? []),
        moduleComposition: paths(module.moduleComposition),
        featuresRoots: paths(module.featuresRoots),
        mappedFiles: paths(module.mappedFiles ?? []),
        useEdges: items(module.useEdges).map((edgeValue) => {
          const edge = record(edgeValue);
          knownFields(edge, ["from", "to"]);
          return { from: text(edge.from), to: text(edge.to) };
        }),
        republications: items(module.republications ?? []).map(republication),
        testRoots,
        // The full census also contains module-level installed/Host qualification.
        // Only this explicitly selected subset has native feature ownership.
        featureTests: {
          testRoots: featureTestRoots,
          ...(featureTests.testFeaturesRoot === undefined
            ? {}
            : { testFeaturesRoot: text(featureTests.testFeaturesRoot) }),
        },
        features: items(module.features).map((featureValue) => {
          const feature = record(featureValue);
          knownFields(feature, ["id", "root", "layers"]);
          return {
            root: text(feature.root),
            layers: items(feature.layers).map((layerValue) => {
              const layer = record(layerValue);
              knownFields(layer, ["root", "role"]);
              return { root: text(layer.root), role: role(layer.role) };
            }),
          };
        }),
      };
    }),
  };
}

type FeatureModule = Awaited<ReturnType<typeof readFeatureProfile>>["modules"][number];

/** Translate owned facts without implementing or weakening the native FMS rules. */
export function featureModuleCheckConfig(
  consumerRoot: string,
  module: FeatureModule,
): NodeCheckConfig {
  return {
    consumerRoot,
    sourceRoots: [module.sourceRoot],
    structure: {
      featuresRoots: module.featuresRoots,
      featureRoots: module.features.map((feature) => feature.root),
      roleRoots: module.features.flatMap((feature) => feature.layers),
    },
    surfaces: {
      public: module.publicApi,
      internalApi: module.internalApi,
      compositionContract: module.compositionContract,
      compositionSurface: module.compositionSurfaces,
      testing: module.testing,
    },
    mappedFiles: module.mappedFiles,
    moduleComposition: module.moduleComposition,
    useEdges: module.useEdges,
    republications: module.republications,
    ...module.featureTests,
  };
}

export function checkFeatureProfileModule(consumerRoot: string, module: FeatureModule) {
  return checkFeatureModuleOnDisk(featureModuleCheckConfig(consumerRoot, module));
}
