import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packPackages, packedPackage, readObject, type PackedPackage } from "./artifacts.ts";
import { qualifyConsumerInstall, repositoryRoot, runNode, runPnpm } from "./command.ts";
import { inspectCopyReceipt } from "./copy-receipt.ts";

const quote = (value: string) => JSON.stringify(value);

interface PairNames {
  readonly aContracts: string;
  readonly bContracts: string;
  readonly aModule: string;
  readonly bModule: string;
  readonly aDocument: string;
  readonly bDocument: string;
}

function pairNames(a: readonly PackedPackage[], b: readonly PackedPackage[]): PairNames {
  return {
    aContracts: packedPackage(a, "document-gm-contracts").name,
    bContracts: packedPackage(b, "document-gm-contracts").name,
    aModule: packedPackage(a, "document-gm").name,
    bModule: packedPackage(b, "document-gm").name,
    aDocument: packedPackage(a, "document").name,
    bDocument: packedPackage(b, "document").name,
  };
}

async function preparePairHost(
  parent: string,
  first: string,
  a: readonly PackedPackage[],
  b: readonly PackedPackage[],
): Promise<string> {
  const packages = [...a, ...b];
  assert.equal(new Set(packages.map((item) => item.name)).size, packages.length);
  const archiveMap = Object.fromEntries(
    packages.map((item) => [item.name, `file:${item.archive}`]),
  );
  const peerNames = [
    "@get-modular/assembly",
    "@get-modular/core",
    "@get-modular/observation",
    "@get-modular/resources",
    "live-module-updates",
  ];
  const versions = Object.fromEntries(
    await Promise.all(
      peerNames.map(async (name) => {
        const manifest = await readObject(join(first, "node_modules", name, "package.json"));
        assert.equal(typeof manifest.version, "string");
        return [name, manifest.version] as const;
      }),
    ),
  );
  const ts = await readObject(join(first, "node_modules/typescript/package.json"));
  const nodeTypes = await readObject(join(first, "node_modules/@types/node/package.json"));
  const source = await readObject(join(first, "package.json"));
  assert.equal(typeof ts.version, "string");
  assert.equal(typeof nodeTypes.version, "string");
  assert.equal(typeof source.packageManager, "string");
  const host = join(parent, "host");
  await mkdir(host);
  await writeFile(
    join(host, "package.json"),
    `${JSON.stringify(
      {
        name: "frontend-two-copy-test",
        private: true,
        type: "module",
        packageManager: source.packageManager,
        dependencies: { ...archiveMap, ...versions },
        devDependencies: { typescript: ts.version, "@types/node": nodeTypes.version },
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(host, "pnpm-workspace.yaml"),
    `overrides:\n${Object.entries(archiveMap)
      .map(([name, archive]) => `  ${JSON.stringify(name)}: ${JSON.stringify(archive)}`)
      .join("\n")}\n`,
  );
  await qualifyConsumerInstall(host);
  return host;
}

export async function qualifyPairRuntime(host: string, names: PairNames): Promise<void> {
  const { aContracts, bContracts, aModule, bModule, aDocument, bDocument } = names;
  await writeFile(
    join(host, "pair.mjs"),
    `import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { assemblyFor, wrapEntry } from "@get-modular/assembly";
import { createScope } from "@get-modular/resources";
import { createMemoryDocumentStore as storeA } from ${quote(`${aDocument}/memory`)};
import { createMemoryDocumentStore as storeB } from ${quote(`${bDocument}/memory`)};
import * as A from ${quote(`${aModule}/testing`)};
import * as B from ${quote(`${bModule}/testing`)};
import * as AC from ${quote(aContracts)};
import * as BC from ${quote(bContracts)};
const rootRequire = createRequire(import.meta.url);
const requireA = createRequire(import.meta.resolve(${quote(`${aModule}/testing`)}));
const requireB = createRequire(import.meta.resolve(${quote(`${bModule}/testing`)}));
for (const dependency of ["@get-modular/assembly", "@get-modular/core", "@get-modular/observation", "@get-modular/resources"]) {
  const expected = realpathSync(rootRequire.resolve(dependency));
  assert.equal(realpathSync(requireA.resolve(dependency)), expected);
  assert.equal(realpathSync(requireB.resolve(dependency)), expected);
}
assert.notEqual(AC.DocumentCapability.id, BC.DocumentCapability.id);
assert.notEqual(A.documentEntry.declaration.implementationId, B.documentEntry.declaration.implementationId);
const api = assemblyFor();
const prep = await api.prepare({ profileId: "test/two-copies", modules: [A.documentGroup, A.confirmedViewEntry, B.documentGroup, B.confirmedViewEntry], roots: { a: A.documentEntry, av: A.confirmedViewEntry, b: B.documentEntry, bv: B.confirmedViewEntry }, inputs: { as: A.borrowedStoreInput, ac: A.confirmedInput, bs: B.borrowedStoreInput, bc: B.confirmedInput } });
assert.equal(prep.status, "prepared");
const ownerA = createScope({ name: "a" }), ownerB = createScope({ name: "b" }), runScope = createScope({ name: "run" });
try {
  const ca = A.createConfirmedSession(ownerA.resources), cb = B.createConfirmedSession(ownerB.resources);
  const result = await prep.prepared.run({ scope: runScope.resources, inputs: { as: { [AC.StoreCapability.id]: storeA() }, ac: { [AC.ConfirmedDocumentCapability.id]: ca.readonly }, bs: { [BC.StoreCapability.id]: storeB() }, bc: { [BC.ConfirmedDocumentCapability.id]: cb.readonly } } });
  assert.equal(result.status, "succeeded");
  const a = ca.bind(result.roots.a, async (f) => await f()), b = cb.bind(result.roots.b, async (f) => await f());
  const av = result.roots.av.open(), bv = result.roots.bv.open();
  try {
    await Promise.all([a.read(), b.read()]);
    await Promise.all([a.rename({ title: "Alpha", expectedRevision: 0 }), b.rename({ title: "Beta", expectedRevision: 0 })]);
    assert.deepEqual(av.getSnapshot(), { status: "found", document: { title: "Alpha", revision: 1 } });
    assert.deepEqual(bv.getSnapshot(), { status: "found", document: { title: "Beta", revision: 1 } });
  } finally { await av.close(); await bv.close(); }
} finally {
  const run = await runScope.control.close();
  const first = await ownerA.control.close();
  const second = await ownerB.control.close();
  assert.ok([run, first, second].every((report) => report.complete));
}
const cross = await api.prepare({ profileId: "test/cross", modules: [A.documentGroup], roots: { a: A.documentEntry }, inputs: { wrong: B.borrowedStoreInput }, bindings: [{ consumerImplementationId: A.documentEntry.declaration.implementationId, slotId: "store", providerImplementationIds: [B.borrowedStoreInput.declaration.implementationId] }] });
assert.equal(cross.status, "failed"); assert.equal(cross.error.code, "assembly.prepare.core-rejected");
assert.deepEqual(cross.diagnostics.map(({code, coordinate}) => ({code, coordinate})), [{
  code: "binding.capability-missing",
  coordinate: { implementationId: A.documentEntry.declaration.implementationId, slotId: "store", providerImplementationId: B.borrowedStoreInput.declaration.implementationId },
}]);
const duplicate = await api.prepare({ profileId: "test/duplicate", modules: [A.documentEntry, wrapEntry(A.documentEntry, (factory) => factory)], roots: { a: A.documentEntry }, inputs: { store: A.borrowedStoreInput } });
assert.equal(duplicate.status, "failed"); assert.equal(duplicate.error.code, "assembly.prepare.duplicate-module");
`,
  );
  await runNode([join(host, "pair.mjs")], host);
}

async function qualifyPairTypes(host: string, names: PairNames): Promise<void> {
  const { aContracts, bContracts } = names;
  await writeFile(
    join(host, "types.ts"),
    `import type { DocumentCapabilities as A } from ${quote(aContracts)};
import type { DocumentCapabilities as B } from ${quote(bContracts)};
import { DocumentCapability as AC } from ${quote(aContracts)};
import { DocumentCapability as BC } from ${quote(bContracts)};
type AssertFalse<T extends false> = T;
type AssertTrue<T extends true> = T;
export type RejectCross = AssertFalse<A extends B ? true : false>;
export type RejectReverseCross = AssertFalse<B extends A ? true : false>;
export type LiteralA = AssertTrue<string extends typeof AC.id ? false : true>;
export type LiteralB = AssertTrue<string extends typeof BC.id ? false : true>;
export type Distinct = AssertFalse<typeof AC.id extends typeof BC.id ? true : false>;
`,
  );
  await writeFile(
    join(host, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          strict: true,
          target: "ES2024",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          noEmit: true,
          skipLibCheck: false,
          types: ["node"],
        },
        include: ["types.ts"],
      },
      null,
      2,
    )}\n`,
  );
  await runPnpm(["exec", "stack-toolchain", "compile", "--project", join(host, "tsconfig.json")]);
  await runNode(
    [
      join(host, "node_modules/typescript/bin/tsc"),
      "--project",
      join(host, "tsconfig.json"),
      "--pretty",
      "false",
    ],
    host,
  );
}

/** Two independently copied and packed projects must compose under one shared GM runtime. */
export async function qualifyCopyPair(
  first: string,
  projectId: string,
  scope: string,
): Promise<void> {
  const parent = await mkdtemp(join(tmpdir(), "frontend-copy-pair-"));
  try {
    const second = join(parent, "second");
    const peerId = `${projectId}-peer`;
    assert.match(peerId, /^[a-z][a-z0-9-]{0,62}$/u);
    // A persistent copy has a destination and does not enter the parent-only pair qualification.
    await runPnpm(["template:copy", "--", second, peerId, scope], repositoryRoot, [0], {
      timeoutMs: 1_200_000,
    });
    for (const copy of [first, second]) {
      assert.deepEqual(await inspectCopyReceipt(copy), {
        status: "matches",
        sourceRevision: "unknown",
      });
    }
    const a = await packPackages(join(parent, "archives-a"), first);
    const b = await packPackages(join(parent, "archives-b"), second);
    const host = await preparePairHost(parent, first, a, b);
    const names = pairNames(a, b);
    await qualifyPairRuntime(host, names);
    await qualifyPairTypes(host, names);
    process.stdout.write(
      "Two installed same-scope copies: runtime, refusal and both TypeScript contracts PASS\n",
    );
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const parent = await mkdtemp(join(tmpdir(), "frontend-first-copy-"));
  try {
    const first = join(parent, "first");
    const projectId = "pair-first";
    const scope = "@pair-test/";
    await runPnpm(["template:copy", "--", first, projectId, scope], repositoryRoot, [0], {
      timeoutMs: 1_200_000,
    });
    await qualifyCopyPair(first, projectId, scope);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
}
