import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import {
  assertPackedConsumerCoverage,
  packPackages,
  readObject,
  type PackedPackage,
} from "./artifacts.ts";
import { qualifyConsumerInstall, repositoryRoot, runNode, runPnpm } from "./command.ts";
import { assertCopyPath } from "./copy-consumer.ts";

// Stack owns the native packed-consumer gate. This supplement retains frozen
// online/offline replay, the runtime builtin tripwire and the contract variance probe.

function dependencyNames(report: unknown): readonly string[] {
  const names = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value !== "object" || value === null) {
      throw new Error("Unexpected native pnpm dependency report.");
    }
    if (!("dependencies" in value)) {
      return;
    }
    const dependencies = value.dependencies;
    if (typeof dependencies !== "object" || dependencies === null || Array.isArray(dependencies)) {
      throw new Error("Unexpected native pnpm dependency entries.");
    }
    for (const [name, dependency] of Object.entries(dependencies)) {
      names.add(name);
      visit(dependency);
    }
  };
  if (!Array.isArray(report) || report.length !== 1) {
    throw new Error("Expected one isolated pnpm consumer.");
  }
  visit(report[0]);
  return [...names].toSorted();
}

interface ConsumerProfile {
  readonly id: string;
  readonly packages: readonly PackedPackage[];
  readonly peers: Readonly<Record<string, string>>;
  readonly portable: boolean;
  readonly source: string;
  readonly files: readonly string[];
}

function object(value: unknown): Record<string, unknown> {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value));
  return Object.fromEntries(Object.entries(value));
}

function strings(value: unknown): readonly string[] {
  assert.ok(Array.isArray(value));
  return value.map((entry: unknown) => {
    assert.ok(typeof entry === "string");
    return entry;
  });
}

/** Native configuration owns the roster; this supplement retains the extra product probes. */
export async function consumerProfiles(
  sourceRoot: string,
  packages: readonly PackedPackage[],
): Promise<readonly ConsumerProfile[]> {
  await assertCopyPath(sourceRoot, "toolchain.config.json");
  const config = await readObject(join(sourceRoot, "toolchain.config.json"));
  const profiles = object(config.consumers).profiles;
  assert.ok(Array.isArray(profiles));
  const ids = new Set<string>();
  const entries: readonly unknown[] = profiles;
  const selected: ConsumerProfile[] = [];
  for (const value of entries) {
    const profile = object(value);
    assert.ok(typeof profile.id === "string" && typeof profile.entry === "string");
    assert.match(profile.id, /^[a-z0-9][a-z0-9-]*$/u);
    assert.ok(!ids.has(profile.id), "Consumer profile IDs must be unique");
    ids.add(profile.id);
    const portable = profile.portable ?? false;
    assert.ok(typeof portable === "boolean");
    const files = strings(profile.files ?? []);
    assert.equal(new Set([profile.entry, ...files]).size, files.length + 1);
    for (const file of [profile.entry, ...files]) {
      assert.ok(!isAbsolute(file) && !file.startsWith("-") && !/[\\:\0]/u.test(file));
      assert.ok(
        !["package.json", "pnpm-workspace.yaml", "tsconfig.json", "portable-hook.ts"].includes(
          file,
        ),
      );
      await assertCopyPath(sourceRoot, file);
    }
    const peers = Object.fromEntries(
      await Promise.all(
        strings(profile.install ?? []).map(async (name) => {
          assert.match(name, /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/u);
          const manifest = await readObject(join(sourceRoot, "node_modules", name, "package.json"));
          assert.ok(typeof manifest.version === "string");
          return [name, manifest.version] as const;
        }),
      ),
    );
    selected.push({
      id: profile.id,
      packages: strings(profile.packages).map((name) => {
        const packed = packages.find((candidate) => candidate.name === name);
        assert.ok(packed, `Missing packed package: ${name}`);
        return packed;
      }),
      peers,
      portable,
      source: profile.entry,
      files,
    });
  }
  return selected;
}

async function qualify(parent: string, profile: ConsumerProfile): Promise<void> {
  const { id, packages, peers, portable, source, files } = profile;
  const root = join(parent, id);
  await mkdir(root);
  const rootManifest = await readObject(join(repositoryRoot, "package.json"));
  const nodeTypes = await readObject(join(repositoryRoot, "node_modules/@types/node/package.json"));
  const archives = Object.fromEntries(
    packages.map(({ name, archive }) => [name, `file:${archive}`]),
  );
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        name: `isolated-${id}`,
        private: true,
        type: "module",
        packageManager: rootManifest.packageManager,
        dependencies: { ...archives, ...peers },
        ...(!portable ? { devDependencies: { "@types/node": nodeTypes.version } } : {}),
      },
      null,
      2,
    )}\n`,
  );
  // These overrides route private 0.0.0 examples to their actual native archives.
  // They exist only in this consumer, never in the maintained runtime manifests.
  await writeFile(
    join(root, "pnpm-workspace.yaml"),
    `overrides:\n${Object.entries(archives)
      .map(([name, archive]) => `  ${JSON.stringify(name)}: ${JSON.stringify(archive)}`)
      .join("\n")}\n`,
  );
  await qualifyConsumerInstall(root);
  const report = await runPnpm(["list", "--prod", "--depth", "Infinity", "--json"], root);
  const parsed: unknown = JSON.parse(report.stdout);
  assert.deepEqual(
    dependencyNames(parsed),
    [...Object.keys(archives), ...Object.keys(peers)].toSorted(),
  );
  const consumer = source;
  for (const file of [source, ...files]) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await copyFile(join(repositoryRoot, file), join(root, file));
  }
  await writeFile(
    join(root, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2024",
          lib: portable ? ["ES2024"] : ["ES2024", "DOM"],
          module: "NodeNext",
          moduleResolution: "NodeNext",
          strict: true,
          exactOptionalPropertyTypes: true,
          noUncheckedIndexedAccess: true,
          skipLibCheck: false,
          noEmit: true,
          types: portable ? [] : ["node"],
          allowImportingTsExtensions: true,
          verbatimModuleSyntax: true,
        },
        files: [consumer],
      },
      null,
      2,
    )}\n`,
  );
  await runNode(
    [
      join(repositoryRoot, "node_modules/typescript/bin/tsc"),
      "--project",
      join(root, "tsconfig.json"),
      "--pretty",
      "false",
    ],
    root,
  );
  const hook = join(root, "portable-hook.ts");
  if (portable) {
    await copyFile(join(repositoryRoot, "tests/consumers/portable-hook.ts"), hook);
  }
  await runNode([...(portable ? ["--import", hook] : []), join(root, consumer)], root);
  if (id === "contracts") {
    await writeFile(
      join(root, consumer),
      [
        'import type { DocumentStore, RenameDocument } from "@starter/document-contracts";',
        'const narrower: (value: RenameDocument & { readonly title: "Only" }) => Promise<never> = () => Promise.reject();',
        'export const invalid: DocumentStore = { load: () => Promise.resolve({ status: "empty" }), renameIfRevision: narrower };',
      ].join("\n"),
    );
    const refused = await runNode(
      [
        join(repositoryRoot, "node_modules/typescript/bin/tsc"),
        "--project",
        join(root, "tsconfig.json"),
        "--pretty",
        "false",
      ],
      root,
      [2],
    );
    assert.match(refused.stdout, /TS2322/u);
    assert.match(refused.stdout, /renameIfRevision|Only/u);
  }
  process.stdout.write(
    `${id}: native archive, frozen install, declarations, runtime and closure PASS\n`,
  );
}

if (import.meta.main) {
  const root = await mkdtemp(join(tmpdir(), "starter-packed-consumers-"));
  try {
    const packages = await packPackages(join(root, "archives"));
    const consumers = await consumerProfiles(repositoryRoot, packages);
    assertPackedConsumerCoverage(
      packages,
      consumers.map((consumer) => consumer.packages),
    );
    for (const consumer of consumers) {
      await qualify(root, consumer);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
