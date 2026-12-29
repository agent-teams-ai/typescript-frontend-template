import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { readObject } from "./artifacts.ts";
import {
  consumerQualificationTimeoutMs,
  qualifyConsumerInstall,
  runGit,
  runPnpm,
} from "./command.ts";
import { assertCopyPath, prepareConsumerCopy } from "./copy-consumer.ts";

interface GrowthFeature {
  readonly id: string;
  readonly feature: string;
  readonly source: string;
  readonly consumer: string;
  readonly dependencies: readonly string[];
}

function object(value: unknown): Record<string, unknown> {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value));
  return Object.fromEntries(Object.entries(value));
}

function items(value: unknown): readonly unknown[] {
  assert.ok(Array.isArray(value));
  const result: readonly unknown[] = value;
  return result;
}

function operationPaths(operations: readonly Record<string, unknown>[]): readonly string[] {
  return operations
    .map(({ path }) => {
      assert.ok(typeof path === "string");
      return path;
    })
    .toSorted();
}

function replaceOnce(bytes: string, from: string, to: string): string {
  assert.equal(
    bytes.split(from).length,
    2,
    "Growth fixture expects one maintained insertion point.",
  );
  return bytes.replace(from, to);
}

async function updateText(root: string, path: string, edit: (bytes: string) => string) {
  await assertCopyPath(root, path);
  const target = join(root, path);
  await writeFile(target, edit(await readFile(target, "utf8")));
}

async function updateJson(
  root: string,
  path: string,
  edit: (value: Record<string, unknown>) => void,
) {
  await updateText(root, path, (bytes) => {
    const parsed: unknown = JSON.parse(bytes);
    const value = object(parsed);
    edit(value);
    return JSON.stringify(value, null, 2) + "\n";
  });
}

const packageRoot = (id: string) => "packages/" + id;
const sourceRoot = (id: string) => packageRoot(id) + "/src";
const featureRoot = (feature: GrowthFeature) =>
  sourceRoot(feature.id) + "/features/" + feature.feature;
const apiPath = (feature: GrowthFeature) => featureRoot(feature) + "/application/api.ts";
const consumerPath = (id: string) => "tests/" + id + "/consumer.ts";

function growthFeatures(scope: string): readonly GrowthFeature[] {
  return [
    {
      id: "csv-format",
      feature: "csv",
      dependencies: [],
      source:
        [
          "/** Encode a text cell without assuming a locale or a storage provider. */",
          "export function encodeCsvField(value: string): string {",
          "  return '\"' + value.replaceAll('\"', '\"\"') + '\"';",
          "}",
        ].join("\n") + "\n",
      consumer:
        [
          'import { encodeCsvField } from "' + scope + 'csv-format";',
          "",
          'if (encodeCsvField(\'a,"b"\\n\') !== \'"a,""b""\\n"\') {',
          '  throw new Error("The independent CSV consumer received a malformed cell.");',
          "}",
        ].join("\n") + "\n",
    },
    {
      id: "document-export",
      feature: "export",
      dependencies: ["document-contracts", "csv-format"],
      source:
        [
          'import type { DocumentApi } from "' + scope + 'document-contracts";',
          'import { encodeCsvField } from "' + scope + 'csv-format";',
          "",
          "export type ExportResult =",
          '  | { readonly status: "ready"; readonly content: string }',
          '  | { readonly status: "empty" }',
          '  | { readonly status: "unavailable" };',
          "",
          'export async function exportDocument(source: Pick<DocumentApi, "read">): Promise<ExportResult> {',
          "  const result = await source.read();",
          '  if (result.status !== "found") {',
          "    return result;",
          "  }",
          "  const { title, revision } = result.document;",
          '  return { status: "ready", content: encodeCsvField(title) + "," + String(revision) + "\\r\\n" };',
          "}",
        ].join("\n") + "\n",
      consumer:
        [
          'import { createDocument } from "' + scope + 'document";',
          'import { createMemoryDocumentStore } from "' + scope + 'document/memory";',
          'import { exportDocument } from "' + scope + 'document-export";',
          "",
          "const document = createDocument(createMemoryDocumentStore());",
          'if ((await exportDocument(document)).status !== "empty") {',
          '  throw new Error("Export must preserve the empty outcome.");',
          "}",
          "const saved = await document.rename({ title: 'A,\"B\"', expectedRevision: 0 });",
          'if (saved.status !== "saved") {',
          '  throw new Error("The installed Document must create a revision.");',
          "}",
          "const exported = await exportDocument(document);",
          'if (exported.status !== "ready" || exported.content !== \'"A,""B""",1\\r\\n\') {',
          '  throw new Error("The installed Export and CSV library must compose.");',
          "}",
          'const unavailable = await exportDocument({ read: () => Promise.resolve({ status: "unavailable" }) });',
          'if (unavailable.status !== "unavailable") {',
          '  throw new Error("Export must preserve the unavailable outcome.");',
          "}",
        ].join("\n") + "\n",
    },
  ];
}

async function scaffoldPackage(
  root: string,
  scope: string,
  projectId: string,
  feature: GrowthFeature,
) {
  const target = "starter." + feature.id;
  const path = packageRoot(feature.id);
  const intent = "intents/create-growth-" + feature.id + ".yaml";
  const planPath = "plans/growth-" + feature.id + ".json";
  await writeFile(
    join(root, intent),
    "schemaVersion: 1\ncompositionId: library-boundary\ntargetRef: " + target + "\n",
    { flag: "wx" },
  );
  const cli = ["--silent", "exec", "agent-teams-foundation"];
  const preview = await runPnpm(
    [...cli, "scaffold-plan", intent, "--consumer", root, "--json"],
    root,
  );
  const plan = object(JSON.parse(preview.stdout) as unknown);
  const targetFact = object(plan.target);
  assert.equal(plan.projectId, projectId);
  assert.equal(targetFact.id, target);
  assert.equal(targetFact.path, path);
  assert.equal(targetFact.packageName, scope + feature.id);
  assert.deepEqual(plan.diagnostics, []);
  const expected = ["package.json", "src/index.ts", "tsconfig.json"].map(
    (file) => path + "/" + file,
  );
  const operations = items(plan.operations).map(object);
  assert.deepEqual(operationPaths(operations), expected.toSorted());
  assert.ok(operations.every((operation) => object(operation.precondition).state === "absent"));
  assert.ok(typeof plan.planDigest === "string");
  await writeFile(join(root, planPath), preview.stdout, { flag: "wx" });
  const applied = await runPnpm(
    [...cli, "scaffold-apply", planPath, "--consumer", root, "--json"],
    root,
  );
  const receipt = object(JSON.parse(applied.stdout) as unknown);
  assert.equal(receipt.planDigest, plan.planDigest);
  assert.equal(receipt.outcome, "applied");
  assert.equal(object(receipt.commit).state, "committed");
  assert.deepEqual(receipt.diagnostics, []);
  const results = items(receipt.operations).map(object);
  assert.deepEqual(operationPaths(results), expected.toSorted());
  assert.ok(results.every((operation) => operation.outcome === "applied"));
  const receiptPath = "plans/growth-" + feature.id + "-receipt.json";
  await writeFile(join(root, receiptPath), applied.stdout, { flag: "wx" });
  process.stdout.write(
    JSON.stringify({ target, planDigest: plan.planDigest, receiptDigest: receipt.receiptDigest }) +
      "\n",
  );
}

async function addPackage(root: string, scope: string, feature: GrowthFeature) {
  const path = packageRoot(feature.id);
  await assertCopyPath(root, path, "directory");
  await mkdir(join(root, "tests", feature.id));
  await mkdir(join(root, dirname(apiPath(feature))), { recursive: true });
  const placeholder = path + "/src/index.ts";
  await assertCopyPath(root, placeholder);
  assert.equal(await readFile(join(root, placeholder), "utf8"), "export {};\n");
  await rm(join(root, placeholder));
  const reference = await readObject(join(root, "packages/document-contracts/package.json"));
  const template = await readObject(join(root, path, "package.json"));
  const entry = "./dist/features/" + feature.feature + "/application/api";
  const manifest = {
    name: template.name,
    version: template.version,
    private: template.private,
    license: reference.license,
    files: template.files,
    type: template.type,
    sideEffects: false,
    exports: { ".": { types: entry + ".d.ts", import: entry + ".js" } },
    scripts: reference.scripts,
    ...(feature.dependencies.length === 0
      ? {}
      : {
          dependencies: Object.fromEntries(
            feature.dependencies.toSorted().map((id) => [scope + id, "workspace:*"]),
          ),
        }),
    agentTeamsArchitecture: template.agentTeamsArchitecture,
  };
  // Reuse the maintained portable compiler profile; the native scaffold has
  // already created and qualified this package's initial boundary.
  const compiler = await readObject(join(root, "packages/document-contracts/tsconfig.json"));
  if (feature.dependencies.length > 0) {
    compiler.references = feature.dependencies.map((id) => ({ path: "../" + id }));
  }
  await updateText(root, path + "/package.json", () => JSON.stringify(manifest, null, 2) + "\n");
  await updateText(root, path + "/tsconfig.json", () =>
    replaceOnce(
      JSON.stringify(compiler, null, 2) + "\n",
      '"include": [\n    "src/**/*.ts"\n  ]',
      '"include": ["src/**/*.ts"]',
    ),
  );
  await writeFile(join(root, apiPath(feature)), feature.source, { flag: "wx" });
  await writeFile(join(root, consumerPath(feature.id)), feature.consumer, { flag: "wx" });
}

function moduleProfile(feature: GrowthFeature) {
  return {
    id: feature.id,
    role: "portable-feature",
    root: packageRoot(feature.id),
    sourceRoot: sourceRoot(feature.id),
    features: [
      {
        id: feature.feature,
        root: featureRoot(feature),
        layers: [{ role: "application", root: featureRoot(feature) + "/application" }],
      },
    ],
    testRoots: ["tests/" + feature.id],
    generatedRoots: [],
    publicApi: [apiPath(feature)],
    compositionSurfaces: [],
    moduleComposition: [],
    featuresRoots: [sourceRoot(feature.id) + "/features"],
    useEdges: [],
    featureTests: { testRoots: [] },
  };
}

async function addArchitecture(root: string, features: readonly GrowthFeature[]) {
  await updateJson(root, "architecture/feature-module-standard.json", (value) => {
    value.modules = [...items(value.modules), ...features.map(moduleProfile)];
    value.excludedRoots = [
      ...items(value.excludedRoots),
      ...features.map((f) => packageRoot(f.id) + "/dist"),
    ];
  });
}

async function addBuildScope(root: string, scope: string, features: readonly GrowthFeature[]) {
  await updateJson(root, "package.json", (value) => {
    value.devDependencies = {
      ...object(value.devDependencies),
      ...Object.fromEntries(features.map((f) => [scope + f.id, "workspace:*"])),
    };
  });
  await updateJson(root, "tsconfig.json", (value) => {
    value.references = [
      ...items(value.references),
      ...features.map((f) => ({ path: packageRoot(f.id) })),
    ];
  });
  await updateJson(root, "tsconfig.quality.json", (value) => {
    value.include = [
      ...items(value.include),
      ...features.map((f) => sourceRoot(f.id) + "/**/*.ts"),
    ];
  });
  await updateText(root, "toolchain.config.json", (bytes) => {
    const anchor = '      "packages/document/src",\n';
    return replaceOnce(
      bytes,
      anchor,
      anchor + features.map((f) => "      " + JSON.stringify(sourceRoot(f.id)) + ",\n").join(""),
    );
  });
  await updateJson(root, ".oxlintrc.type-aware.json", (value) => {
    value.overrides = items(value.overrides).map((entry) => {
      const override = object(entry);
      if ("no-restricted-globals" in object(override.rules)) {
        override.files = [
          ...items(override.files),
          ...features.map((f) => sourceRoot(f.id) + "/**"),
        ];
      }
      return override;
    });
  });
}

async function addSourcePolicy(root: string, scope: string, features: readonly GrowthFeature[]) {
  const roots = features.map((f) => "  - " + sourceRoot(f.id) + "\n").join("");
  await updateText(root, "architecture/foundation/suppression-governance.yaml", (bytes) =>
    replaceOnce(bytes, "  - scripts\n", roots + "  - scripts\n"),
  );
  const csv = features[0];
  const exporting = features[1];
  assert.ok(csv !== undefined && exporting !== undefined);
  const boundary = (feature: GrowthFeature, id: string, allowed: readonly string[]) =>
    [
      "  - id: " + id,
      "    roots: [" + sourceRoot(feature.id) + "]",
      '    packageExports: ["."]',
      "    entrypoints: [" + apiPath(feature) + "]",
      "    allow:",
      "      boundaries: [" + allowed.join(", ") + "]",
      "      packages: " + JSON.stringify(feature.dependencies.map((dep) => scope + dep)),
      "      builtins: []",
      "      runtimeReferences: []",
      "",
    ].join("\n");
  await updateText(root, "architecture/foundation/source-dependencies.yaml", (bytes) => {
    let next = replaceOnce(bytes, "  - scripts\n", roots + "  - scripts\n");
    next = replaceOnce(
      next,
      "  - id: repository.tools\n",
      boundary(csv, "csv.format", []) +
        boundary(exporting, "document.export", ["document.ports", "csv.format"]) +
        "  - id: repository.tools\n",
    );
    const tests = "  - id: repository.tests\n";
    const parts = next.split(tests);
    const before = parts[0];
    const tail = parts[1];
    assert.ok(parts.length === 2 && before !== undefined && tail !== undefined);
    const nextBoundary = "  - id: universal.composition\n";
    const testParts = tail.split(nextBoundary);
    const testSection = testParts[0];
    const following = testParts[1];
    assert.ok(testParts.length === 2 && testSection !== undefined && following !== undefined);
    const changed = replaceOnce(
      testSection,
      "document.file,",
      "document.file, csv.format, document.export,",
    );
    return (
      before +
      tests +
      replaceOnce(
        changed,
        '"' + scope + 'document-contracts",',
        '"' +
          scope +
          'document-contracts", ' +
          features.map((f) => JSON.stringify(scope + f.id)).join(", ") +
          ",",
      ) +
      nextBoundary +
      following
    );
  });
}

async function addCatalog(root: string, scope: string, features: readonly GrowthFeature[]) {
  await updateText(
    root,
    "architecture/package-catalog.yaml",
    (bytes) =>
      bytes +
      features
        .map((f) =>
          [
            "  - id: starter." + f.id,
            "    role: portable-feature",
            "    path: " + packageRoot(f.id),
            "    package_name: " + JSON.stringify(scope + f.id),
            "    owner_document: architecture.starter",
            "",
          ].join("\n"),
        )
        .join(""),
  );
}

export async function addInstalledProfiles(root: string, scope: string) {
  await updateJson(root, "toolchain.config.json", (value) => {
    const consumers = object(value.consumers);
    consumers.profiles = [
      ...items(consumers.profiles),
      {
        id: "csv-format",
        packages: [scope + "csv-format"],
        entry: "tests/csv-format/consumer.ts",
        portable: true,
      },
      {
        id: "document-export",
        packages: ["document-contracts", "document", "csv-format", "document-export"].map(
          (id) => scope + id,
        ),
        entry: "tests/document-export/consumer.ts",
        portable: true,
      },
    ];
    value.consumers = consumers;
  });
}

/** Extend only the disposable, already qualified copy; never change a retained project. */
export async function qualifyGrowth(root: string, scope: string, projectId: string): Promise<void> {
  await assertCopyPath(root, "packages", "directory");
  await assertCopyPath(root, "tests", "directory");
  await assertCopyPath(root, "intents", "directory");
  await assertCopyPath(root, "plans", "directory");
  await runGit(["init"], root);
  const features = growthFeatures(scope);
  await addCatalog(root, scope, features);
  await runGit(["add", "--", "."], root);
  for (const feature of features) {
    await scaffoldPackage(root, scope, projectId, feature);
  }

  // A committed scaffold owns its original transaction files and hardlinks.
  // Develop from the normal Git-selected copy, not by rewriting those bytes.
  await runGit(["add", "--", "."], root);
  const selection = await prepareConsumerCopy(true, root);
  const grown = await mkdtemp(join(tmpdir(), "grown-foundation-consumer-"));
  try {
    await selection.copy(grown);
    for (const feature of features) {
      const base = "plans/growth-" + feature.id;
      const generated = ["package.json", "src/index.ts", "tsconfig.json"].map(
        (file) => packageRoot(feature.id) + "/" + file,
      );
      for (const path of [base + ".json", base + "-receipt.json", ...generated]) {
        assert.deepEqual(await readFile(join(grown, path)), await readFile(join(root, path)));
      }
      await addPackage(grown, scope, feature);
    }
    await addArchitecture(grown, features);
    await addBuildScope(grown, scope, features);
    await addSourcePolicy(grown, scope, features);
    await addInstalledProfiles(grown, scope);
    await qualifyConsumerInstall(grown);
    await runPnpm(["clean"], grown);
    await runPnpm(
      [
        "exec",
        "stack-toolchain",
        "fix",
        "--",
        "toolchain.config.json",
        ...features.flatMap((f) => [apiPath(f), consumerPath(f.id)]),
      ],
      grown,
    );
    await runPnpm(["quality:topology:write"], grown);
    await runPnpm(["check:fast"], grown, [0], { timeoutMs: consumerQualificationTimeoutMs });
    await runPnpm(["foundation:check"], grown);
    const packed = await runPnpm(["test:packed"], grown);
    for (const feature of features) {
      assert.ok(
        packed.stdout.includes(
          feature.id + ": native archive, frozen install, declarations, runtime and closure PASS",
        ),
      );
    }
    const probeFeature = features.find(({ id }) => id === "document-export");
    assert.ok(probeFeature, "growth must generate Document Export");
    const sourcePath = apiPath(probeFeature);
    const target = join(grown, sourcePath);
    const original = await readFile(target);
    try {
      await writeFile(
        target,
        Buffer.concat([
          original,
          Buffer.from('\nexport const qualificationTypeProbe: number = "wrong type";\n'),
        ]),
      );
      const rejected = await runPnpm(["check"], grown, [1, 2], {
        timeoutMs: consumerQualificationTimeoutMs,
      });
      const diagnostics = (rejected.stdout + rejected.stderr).replaceAll("\\", "/");
      assert.ok(
        diagnostics
          .split("\n")
          .some((line) => line.includes(sourcePath) && line.includes("TS2322")),
        "the ordinary check must report the intentional type error in the new package",
      );
    } finally {
      await writeFile(target, original);
    }
    process.stdout.write(
      "Growth: Document Export and independent CSV library, architecture, build, installed consumers and TS2322 rejection PASS\n",
    );
  } finally {
    await rm(grown, { recursive: true, force: true });
  }
}
