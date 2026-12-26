import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { copyConsumer } from "./copy-consumer.ts";
import { checkCommands } from "./check-commands.ts";
import { repositoryRoot, runNode } from "./command.ts";
import { readObject } from "./artifacts.ts";

function ruleIds(value: unknown): readonly string[] {
  if (
    typeof value !== "object" ||
    value === null ||
    !("capabilities" in value) ||
    !Array.isArray(value.capabilities)
  ) {
    throw new Error("Expected the native Foundation capability report.");
  }
  const rules: string[] = [];
  const capabilities: readonly unknown[] = value.capabilities;
  for (const capability of capabilities) {
    if (
      typeof capability !== "object" ||
      capability === null ||
      !("diagnostics" in capability) ||
      !Array.isArray(capability.diagnostics)
    ) {
      throw new Error("Expected native Foundation diagnostics.");
    }
    const diagnostics: readonly unknown[] = capability.diagnostics;
    for (const diagnostic of diagnostics) {
      if (
        typeof diagnostic === "object" &&
        diagnostic !== null &&
        "ruleId" in diagnostic &&
        typeof diagnostic.ruleId === "string"
      ) {
        rules.push(diagnostic.ruleId);
      }
    }
  }
  return rules;
}

const root = await mkdtemp(join(tmpdir(), "starter-boundaries-"));
const cli = join(repositoryRoot, "node_modules/@agent-teams/engineering-foundation/dist/cli.js");
const command = [
  cli,
  "check",
  "architecture.source-dependencies",
  "--consumer",
  root,
  "--format",
  "json",
];
try {
  await copyConsumer(root);
  await checkCommands(root);
  await runNode(command, root);
  const reject = async (
    path: string,
    bytes: string,
    rule: string,
    previous?: string,
  ): Promise<void> => {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
    try {
      const result = await runNode(command, root, [1]);
      const report: unknown = JSON.parse(result.stdout);
      assert.ok(
        ruleIds(report).includes(`architecture.source-dependencies.${rule}`),
        result.stdout,
      );
      process.stdout.write(`${path}: ${rule} rejected\n`);
    } finally {
      if (previous === undefined) {
        await rm(target);
      } else {
        await writeFile(target, previous);
      }
    }
  };
  await reject(
    "apps/universal/src/forbidden-node.tsx",
    'import "node:fs";\n',
    "forbidden-builtin-dependency",
  );
  for (const path of [
    "apps/universal/src/components/DocumentEditor/forbidden-composition.ts",
    "apps/universal/app/appearance.tsx",
  ]) {
    const original =
      path === "apps/universal/app/appearance.tsx"
        ? await readFile(join(root, path), "utf8")
        : undefined;
    for (const source of [
      'import { createMemoryDocumentStore } from "@starter/document/memory";\nexport const store = createMemoryDocumentStore();\n',
      'import { createDocument } from "@starter/document";\nexport const assemble = createDocument;\n',
    ]) {
      await reject(path, source, "forbidden-package-dependency", original);
    }
  }
  await reject(
    "apps/universal/app/appearance.tsx",
    'export { createDocumentApi } from "../composition/createDocumentApi";\n',
    "forbidden-boundary-dependency",
    await readFile(join(root, "apps/universal/app/appearance.tsx"), "utf8"),
  );
  await reject(
    "apps/universal/app/appearance.tsx",
    'export { default } from "./_layout";\n',
    "forbidden-boundary-dependency",
    await readFile(join(root, "apps/universal/app/appearance.tsx"), "utf8"),
  );
  await reject(
    "apps/universal/app/second-composition.tsx",
    'import { createMemoryDocumentStore } from "@starter/document/memory";\nexport const store = createMemoryDocumentStore();\n',
    "unclassified-source-file",
  );
  // The approved application entry can choose a different adapter without granting UI that access.
  const assembly = "apps/universal/composition/createDocumentApi.ts";
  const originalAssembly = await readFile(join(root, assembly), "utf8");
  try {
    await writeFile(
      join(root, assembly),
      `import { createDocument } from "@starter/document";\nimport type { DocumentApi, DocumentStore } from "@starter/document-contracts";\nconst store: DocumentStore = { load: async () => ({ status: "empty" }), renameIfRevision: async () => ({ status: "unavailable" }) };\nexport const createDocumentApi = (): DocumentApi => createDocument(store);\n`,
    );
    await runNode(command, root);
    process.stdout.write("Application adapter substitution accepted\n");
  } finally {
    await writeFile(join(root, assembly), originalAssembly);
  }
  const application = "packages/document/src/features/document/application/create-document.ts";
  const previous = await readFile(join(root, application), "utf8");
  await reject(
    application,
    `import "node:fs";\n${previous}`,
    "forbidden-builtin-dependency",
    previous,
  );
  await reject(
    "scripts/forbidden-network.ts",
    'import "node:net";\n',
    "forbidden-builtin-dependency",
  );
  await reject(
    "packages/document/unclassified.ts",
    "export const unclassified = true;\n",
    "unclassified-source-file",
  );
  await mkdir(join(root, "packages/unclassified/src"), { recursive: true });
  await writeFile(
    join(root, "packages/unclassified/src/index.ts"),
    "export const unclassified = true;\n",
  );
  await reject(
    "packages/unclassified/package.json",
    JSON.stringify({
      name: "@qualification/unclassified",
      version: "0.0.0",
      private: true,
      type: "module",
    }),
    "uncovered-workspace-package-root",
  );
  await rm(join(root, "packages/unclassified"), { recursive: true });
  await runNode(command, root);
  const manifestPath = join(root, "package.json");
  const manifest = await readObject(manifestPath);
  assert.ok(typeof manifest.scripts === "object" && manifest.scripts !== null);
  const scripts: Record<string, unknown> = { ...manifest.scripts };
  assert.ok(typeof scripts.check === "string");
  const rejectScripts = async (changes: Record<string, unknown>, message: RegExp) => {
    await writeFile(
      manifestPath,
      JSON.stringify({ ...manifest, scripts: { ...scripts, ...changes } }),
    );
    await assert.rejects(checkCommands(root), message);
    process.stdout.write(`package.json: ${message.source} rejected\n`);
  };
  await rejectScripts({ test: "echo pass" }, /changed its command/u);
  await rejectScripts(
    { check: scripts.check.replace(" && pnpm frontend:check", "") },
    /must run pnpm frontend:check/u,
  );
  for (const name of ["frontend:check", "identity:check", "tokens:check", "test:frontend-model"]) {
    await rejectScripts({ [name]: undefined }, /changed its command/u);
    await rejectScripts({ [name]: "echo pass" }, /changed its command/u);
  }
  await writeFile(manifestPath, JSON.stringify(manifest));
  for (const [path, name] of [
    ["apps/universal/package.json", "typecheck"],
    ["apps/desktop/package.json", "build"],
  ] as const) {
    const appPath = join(root, path);
    const app = await readObject(appPath);
    assert.ok(typeof app.scripts === "object" && app.scripts !== null);
    try {
      await writeFile(
        appPath,
        JSON.stringify({ ...app, scripts: { ...app.scripts, [name]: "echo pass" } }),
      );
      await assert.rejects(checkCommands(root), /changed its command/u);
      process.stdout.write(`${path}: ${name} no-op rejected\n`);
    } finally {
      await writeFile(appPath, JSON.stringify(app));
    }
  }
  await rejectScripts(
    { check: scripts.check.replace(" && pnpm test:boundaries", "") },
    /must run pnpm test:boundaries/u,
  );
  await rejectScripts({ check: `${scripts.check} && false || true` }, /only pnpm scripts/u);
} finally {
  await rm(root, { recursive: true, force: true });
}
