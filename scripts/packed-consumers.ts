import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  assertPackedConsumerCoverage,
  packPackages,
  packedPackage,
  readObject,
  type PackedPackage,
} from "./artifacts.ts";
import { qualifyConsumerInstall, repositoryRoot, runNode, runPnpm } from "./command.ts";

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
  readonly source?: string;
}

async function qualify(parent: string, profile: ConsumerProfile): Promise<void> {
  const { id, packages, peers, portable, source } = profile;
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
  if (id === "live") {
    const provenance = await readObject(
      join(repositoryRoot, "tests/fixtures/live-module-updates-provenance.json"),
    );
    assert.equal(peers["live-module-updates"], provenance.version);
    const installed = await readObject(join(root, "node_modules/live-module-updates/package.json"));
    assert.equal(installed.name, "live-module-updates");
    assert.equal(installed.version, provenance.version);
    assert.equal(installed.private, undefined);
    assert.equal(typeof provenance.integrity, "string");
    assert.ok(
      (await readFile(join(root, "pnpm-lock.yaml"), "utf8")).includes(
        `\n  live-module-updates@${String(provenance.version)}:\n    resolution: {integrity: ${String(provenance.integrity)}}\n`,
      ),
    );
  }
  const report = await runPnpm(["list", "--prod", "--depth", "Infinity", "--json"], root);
  const parsed: unknown = JSON.parse(report.stdout);
  assert.deepEqual(
    dependencyNames(parsed),
    [...Object.keys(archives), ...Object.keys(peers)].toSorted(),
  );
  const consumer = id === "live" ? "consumers/consumer.ts" : "consumer.ts";
  if (id === "live") {
    await mkdir(join(root, "consumers"));
    await mkdir(join(root, "fixtures"));
    await copyFile(
      join(repositoryRoot, "tests/fixtures/live-authority.ts"),
      join(root, "fixtures/live-authority.ts"),
    );
  }
  await copyFile(join(repositoryRoot, source ?? `tests/consumers/${id}.ts`), join(root, consumer));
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
      join(root, "consumer.ts"),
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
      [1],
    );
    assert.match(refused.stdout, /TS2322/u);
    assert.match(refused.stdout, /renameIfRevision|Only/u);
  }
  process.stdout.write(
    `${id}: native archive, frozen install, declarations, runtime and closure PASS\n`,
  );
}

const root = await mkdtemp(join(tmpdir(), "starter-packed-consumers-"));
try {
  const packages = await packPackages(join(root, "archives"));
  const contracts = packedPackage(packages, "document-contracts");
  const feature = packedPackage(packages, "document");
  const gm = packedPackage(packages, "document-gm");
  const gmContracts = packedPackage(packages, "document-gm-contracts");
  const peers: Record<string, string> = {};
  const manifest = await readObject(join(repositoryRoot, "packages/document-gm/package.json"));
  if (typeof manifest.peerDependencies !== "object" || manifest.peerDependencies === null) {
    throw new Error("The GM adapter must declare its compatible peers.");
  }
  for (const name of Object.keys(manifest.peerDependencies)) {
    // A static consumer deliberately has no live runtime. Its selected public
    // entry and declarations must work without the optional peer installed.
    if (name === "live-module-updates") {
      continue;
    }
    const installed = await readObject(join(repositoryRoot, "node_modules", name, "package.json"));
    if (typeof installed.version !== "string") {
      throw new Error(`Missing installed peer version: ${name}`);
    }
    peers[name] = installed.version;
  }
  const live = await readObject(
    join(repositoryRoot, "tests/fixtures/live-module-updates-provenance.json"),
  );
  assert.equal(typeof live.version, "string");
  const consumers: readonly ConsumerProfile[] = [
    { id: "contracts", packages: [contracts], peers: {}, portable: true },
    { id: "plain", packages: [contracts, feature], peers: {}, portable: true },
    {
      id: "gm-contracts",
      packages: [contracts, gmContracts],
      peers: {
        "@get-modular/assembly": peers["@get-modular/assembly"] ?? "",
        "@get-modular/core": peers["@get-modular/core"] ?? "",
      },
      portable: false,
    },
    { id: "gm", packages: [contracts, gmContracts, feature, gm], peers, portable: false },
    {
      id: "live",
      packages: [contracts, gmContracts, feature, gm],
      peers: { ...peers, "live-module-updates": String(live.version) },
      portable: false,
    },
  ];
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
