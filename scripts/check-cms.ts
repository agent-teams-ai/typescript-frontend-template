import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { observeSourceGraph } from "@agent-teams/engineering-foundation/source-graph";
import { checkModuleLayout } from "@get-modular/conformance";
import { readObject } from "./artifacts.ts";
import { repositoryRoot } from "./command.ts";
import { readFeatureProfile } from "./feature-profile.ts";

function record(value: unknown): asserts value is Record<string, unknown> {
  assert.ok(
    typeof value === "object" && value !== null && !Array.isArray(value),
    "cms.profile.invalid",
  );
}
function text(value: unknown): string {
  assert.ok(typeof value === "string" && value.length > 0, "cms.mapping.incomplete");
  return value;
}
function paths(value: unknown): readonly string[] {
  assert.ok(Array.isArray(value), "cms.mapping.incomplete");
  const values: readonly unknown[] = value;
  assert.ok(
    values.every((item): item is string => typeof item === "string" && item.length > 0),
    "cms.mapping.incomplete",
  );
  assert.equal(new Set(values).size, values.length, "cms.mapping.duplicate");
  return values;
}

function compositionPaths(
  profile: Record<string, unknown>,
  expected: readonly string[],
): readonly string[] {
  record(profile.staticComposition);
  record(profile.liveComposition);
  const composition = [
    profile.staticComposition.publicEntry,
    profile.staticComposition.entry,
    profile.staticComposition.group,
    profile.staticComposition.root,
    profile.staticComposition.hostDeclaration,
    profile.staticComposition.inputs,
    profile.staticComposition.host,
    profile.staticComposition.cli,
    profile.liveComposition.entry,
    profile.liveComposition.declaration,
    profile.liveComposition.inputs,
  ].map(text);
  for (const [field, suffix] of [
    ["declaration", ".declaration.ts"],
    ["entry", ".module.ts"],
    ["group", ".group.ts"],
    ["root", ".root.ts"],
    ["hostDeclaration", ".declaration.ts"],
    ["inputs", ".inputs.ts"],
  ]) {
    assert.ok(
      text(profile.staticComposition[text(field)]).endsWith(text(suffix)),
      "cms.static-layout.mapping",
    );
  }
  assert.equal(new Set(composition).size, composition.length, "cms.mapping.duplicate");
  // The reference static/live routes stay mandatory. Additional feature groups,
  // modules and roots are owned by the FMS mapping and checked by native layout.
  const referenceMapped = composition.every((path) => expected.includes(path));
  assert.ok(referenceMapped, "cms.composition.mapping");
  return [...new Set([text(profile.staticComposition.declaration), ...expected])];
}

async function checkNativeLayout(
  root: string,
  roots: readonly string[],
  composition: readonly string[],
): Promise<void> {
  const graph = await observeSourceGraph({ consumerRoot: root, roots });
  assert.ok(
    composition.every((path) => graph.files.includes(path)),
    "cms.layout.unobserved-mapping",
  );
  assert.deepEqual(graph.parseFailures, [], "cms.layout.parse-failure");
  assert.deepEqual(graph.unresolved, [], "cms.layout.unresolved");
  assert.deepEqual(graph.unresolvedRuntimeReferences, [], "cms.layout.runtime-reference");
  const useCases = graph.runtimeExports.filter(({ path }) =>
    path.includes("/application/use-cases/"),
  );
  assert.ok(
    useCases.every(({ status }) => status === "complete"),
    "cms.layout.export-facts-incomplete",
  );
  checkModuleLayout({
    files: graph.files,
    imports: graph.edges.map(({ from, to, mode }) => ({
      from,
      to,
      mode: mode === "runtime" ? "value" : "type",
    })),
    useCaseExports: Object.fromEntries(useCases.map(({ path, exports }) => [path, exports])),
  });
}

async function checkCommands(root: string, checks: unknown): Promise<void> {
  const manifest = await readObject(join(root, "package.json"));
  record(manifest.scripts);
  const commands = {
    "architecture:check": "node scripts/check-features.ts",
    "foundation:check": "agent-teams-foundation check",
    test: "node --test tests/**/*.test.ts",
    "test:packed": "node scripts/packed-consumers.ts",
    "test:boundaries": "node scripts/boundary-consumer.ts",
    "test:rename": "node scripts/renamed-consumer.ts",
  };
  assert.deepEqual(
    paths(checks).toSorted(),
    Object.keys(commands)
      .map((name) => `pnpm ${name}`)
      .toSorted(),
    "cms.checks.incomplete",
  );
  for (const [name, command] of Object.entries(commands)) {
    assert.equal(manifest.scripts[name], command, "cms.command.changed");
  }
  const fast = text(manifest.scripts["check:fast"]).split(" && ");
  const complete = text(manifest.scripts.check).split(" && ");
  assert.ok(
    [...fast, ...complete].every((command) => /^pnpm [a-z0-9][a-z0-9:-]*$/u.test(command)),
    "cms.chain.invalid",
  );
  assert.ok(fast.includes("pnpm architecture:check"), "cms.chain.incomplete");
  for (const command of [
    "pnpm check:fast",
    ...Object.keys(commands)
      .filter((name) => name !== "architecture:check")
      .map((name) => `pnpm ${name}`),
  ]) {
    assert.ok(complete.includes(command), "cms.chain.incomplete");
  }
}

/** Checks this adopted starter slice. FMS/Foundation retain source and dependency semantics. */
export async function checkConsumerModuleStandard(root = repositoryRoot): Promise<void> {
  const local = (path: string) => {
    assert.ok(!isAbsolute(path) && !path.split(/[\\/]/u).includes(".."), "cms.path.outside");
    return join(root, path);
  };
  const profilePath = "architecture/consumer-module-standard.json";
  const profile = await readObject(join(root, profilePath));
  const origin = await readObject(
    join(root, "architecture/standards/get-modular-common-assembly.origin.json"),
  );
  const retained = await readFile(
    join(root, "architecture/standards/get-modular-common-assembly.md"),
  );
  assert.deepEqual(
    Object.keys(origin).toSorted(),
    ["anchor", "commit", "path", "repository", "sha256"],
    "cms.origin.invalid",
  );
  assert.equal(origin.repository, "agent-teams-ai/get-modular", "cms.origin.invalid");
  assert.equal(origin.path, "docs/architecture/common-assembly.md", "cms.origin.invalid");
  assert.equal(origin.anchor, "consumer-module-standard", "cms.origin.invalid");
  assert.match(text(origin.commit), /^[a-f0-9]{40}$/u, "cms.origin.invalid");
  assert.match(text(origin.sha256), /^[a-f0-9]{64}$/u, "cms.origin.invalid");
  assert.equal(
    createHash("sha256").update(retained).digest("hex"),
    origin.sha256,
    "cms.retained.digest",
  );
  assert.deepEqual(profile.standard, origin, "cms.pin.drift");
  assert.equal(profile.status, "adopted", "cms.adoption.required");
  assert.deepEqual(profile.exceptions, [], "cms.exception.unsupported");
  assert.equal(
    profile.featureAuthority,
    "architecture/feature-module-standard.json",
    "cms.feature-authority.invalid",
  );
  assert.deepEqual(
    paths(profile.packageAuthority).toSorted(),
    ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"],
    "cms.package-authority.invalid",
  );
  const decision = await readFile(local(text(profile.decisionPath)), "utf8");
  const frontmatter = decision.split("---")[1]?.split("\n") ?? [];
  assert.ok(
    frontmatter.includes(`id: ${text(profile.acceptingDecision)}`) &&
      frontmatter.includes("status: accepted") &&
      frontmatter.includes(`owner: ${text(profile.owner)}`),
    "cms.decision.invalid",
  );
  assert.ok(decision.includes(profilePath), "cms.decision.unlinked");
  const fms = await readFeatureProfile(root);
  const boundaries: (typeof fms.modules)[number][] = [];
  const ordinary: string[] = [];
  for (const module of fms.modules) {
    const manifest = await readObject(join(root, module.root, "package.json"));
    record(manifest.agentTeamsArchitecture);
    const dependencies = [
      manifest.dependencies,
      manifest.peerDependencies,
      manifest.optionalDependencies,
    ].flatMap((value) => {
      if (value === undefined) {
        return [];
      }
      record(value);
      return Object.keys(value);
    });
    if (
      dependencies.some((name) => name.startsWith("@get-modular/")) ||
      text(manifest.agentTeamsArchitecture.role).startsWith("composition")
    ) {
      boundaries.push(module);
    } else {
      ordinary.push(module.sourceRoot);
    }
  }
  assert.deepEqual(
    paths(profile.roots).toSorted(),
    boundaries.map((module) => module.sourceRoot).toSorted(),
    "cms.boundary.mismatch",
  );
  assert.ok(Array.isArray(profile.notAdopted), "cms.not-adopted.invalid");
  const notAdopted: readonly unknown[] = profile.notAdopted;
  const excluded = notAdopted.flatMap((value) => {
    record(value);
    for (const key of ["classification", "rationale", "owner", "reviewTrigger"]) {
      text(value[key]);
    }
    return paths(value.paths);
  });
  assert.deepEqual(excluded.toSorted(), ordinary.toSorted(), "cms.not-adopted.mismatch");
  const contracts = paths(profile.contracts);
  assert.deepEqual(
    contracts.toSorted(),
    fms.modules.flatMap((module) => module.publicApi).toSorted(),
    "cms.contract.mapping",
  );
  for (const module of boundaries) {
    for (const path of [...module.compositionSurfaces, ...module.moduleComposition]) {
      assert.ok(
        path.startsWith(`${module.sourceRoot}/`) && !path.split(/[\\/]/u).includes(".."),
        "cms.composition.outside-owner",
      );
    }
  }
  const composition = compositionPaths(
    profile,
    boundaries.flatMap((module) => [...module.compositionSurfaces, ...module.moduleComposition]),
  );
  const tests = paths(profile.testMapping);
  // This starter's actual acceptance routes, independent of the adopted mapping.
  for (const required of [
    "tests/document-gm/composition.test.ts",
    "tests/document-gm/conformance.test.ts",
    "tests/document-gm/live-document.test.ts",
    "tests/document/store-contract.ts",
    "tests/document/store-contract.test.ts",
    "tests/consumers/gm-contracts.ts",
    "tests/consumers/gm.ts",
    "tests/consumers/live.ts",
  ]) {
    assert.ok(tests.includes(required), "cms.tests.incomplete");
  }
  for (const path of [
    text(profile.decisionPath),
    ...paths(profile.packageAuthority),
    ...contracts,
    ...composition,
    ...tests,
  ]) {
    assert.ok((await stat(local(path))).isFile(), "cms.path.missing");
  }
  await checkNativeLayout(root, paths(profile.roots), composition);
  await checkCommands(root, profile.checks);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv[2], "--consumer", "Expected --consumer PATH.");
  assert.equal(process.argv.length, 4, "Expected --consumer PATH.");
  await checkConsumerModuleStandard(resolve(text(process.argv[3])));
  process.stdout.write("CMS profile, retained pin, inventory and command bindings PASS\n");
}
