import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { copyConsumer } from "./copy-consumer.ts";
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

/** A new declared composition root must use the same native CMS check. */
async function qualifyAdditionalComposition(
  root: string,
  command: readonly string[],
): Promise<void> {
  const path = "packages/document-gm/src/composition/secondary.root.ts";
  const fmsPath = join(root, "architecture/feature-module-standard.json");
  const original = await readFile(fmsPath, "utf8");
  const fms = await readObject(fmsPath);
  assert.ok(Array.isArray(fms.modules));
  const modules: readonly unknown[] = fms.modules;
  const extended = modules.map((module) => {
    assert.ok(typeof module === "object" && module !== null && "id" in module);
    if (module.id !== "document-gm") {
      return module;
    }
    assert.ok("moduleComposition" in module && Array.isArray(module.moduleComposition));
    const composition: readonly unknown[] = module.moduleComposition;
    return { ...module, moduleComposition: [...composition, path] };
  });
  const reference = await readFile(
    join(root, "packages/document-gm/src/composition/document.root.ts"),
    "utf8",
  );
  const secondary = reference.replace("starter/node", "starter/node-secondary");
  await writeFile(join(root, path), secondary, { flag: "wx" });
  await writeFile(fmsPath, JSON.stringify({ ...fms, modules: extended }));
  try {
    await runNode(command, root);
    process.stdout.write("CMS: additional declared native composition root PASS\n");
    const outside = extended.map((module) => {
      if (module.id !== "document-gm") {
        return module;
      }
      assert.ok("moduleComposition" in module && Array.isArray(module.moduleComposition));
      const composition: readonly unknown[] = module.moduleComposition;
      return { ...module, moduleComposition: [...composition, "scripts/command.ts"] };
    });
    await writeFile(fmsPath, JSON.stringify({ ...fms, modules: outside }));
    const refused = await runNode(command, root, [1]);
    assert.match(refused.stderr, /cms\.composition\.outside-owner/u);
    process.stdout.write("CMS: outside-owner composition mapping rejected\n");
  } finally {
    await writeFile(fmsPath, original);
    await rm(join(root, path));
  }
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
  const cmsPath = join(root, "architecture/consumer-module-standard.json");
  const cms = await readObject(cmsPath);
  const cmsCommand = [join(repositoryRoot, "scripts/check-cms.ts"), "--consumer", root];
  await runNode(cmsCommand, root);
  const rejectCmsFile = async (path: string, candidate: string, diagnostic: string) => {
    const original = await readFile(path, "utf8");
    await writeFile(path, candidate);
    try {
      const result = await runNode(cmsCommand, root, [1]);
      assert.ok(result.stderr.includes(diagnostic), result.stderr);
      process.stdout.write(`CMS: ${diagnostic} rejected\n`);
    } finally {
      await writeFile(path, original);
    }
  };
  const rejectCms = (candidate: Record<string, unknown>, diagnostic: string) =>
    rejectCmsFile(cmsPath, JSON.stringify(candidate), diagnostic);
  await rejectCms({ ...cms, standard: {} }, "cms.pin.drift");
  await rejectCms({ ...cms, roots: ["packages/not-a-gm-boundary/src"] }, "cms.boundary.mismatch");
  await rejectCms({ ...cms, exceptions: [{ paths: ["**"] }] }, "cms.exception.unsupported");
  await rejectCms({ ...cms, staticComposition: {} }, "cms.mapping.incomplete");
  assert.ok(Array.isArray(cms.testMapping));
  await rejectCms(
    { ...cms, testMapping: cms.testMapping.filter((path) => path !== "tests/consumers/live.ts") },
    "cms.tests.incomplete",
  );
  const modulePath = join(root, "packages/document/package.json");
  const module = await readObject(modulePath);
  await rejectCmsFile(
    modulePath,
    JSON.stringify({ ...module, peerDependencies: { "@get-modular/assembly": "0.8.0" } }),
    "cms.boundary.mismatch",
  );
  const retainedPath = join(root, "architecture/standards/get-modular-common-assembly.md");
  await rejectCmsFile(
    retainedPath,
    `${await readFile(retainedPath, "utf8")}\n`,
    "cms.retained.digest",
  );
  const packagePath = join(root, "package.json");
  const packageManifest = await readObject(packagePath);
  assert.ok(typeof packageManifest.scripts === "object" && packageManifest.scripts !== null);
  const scripts: Record<string, unknown> = { ...packageManifest.scripts };
  await rejectCmsFile(
    packagePath,
    JSON.stringify({ ...packageManifest, scripts: { ...scripts, test: "echo pass" } }),
    "cms.command.changed",
  );
  assert.ok(typeof scripts.check === "string");
  const unchecked = scripts.check
    .split(" && ")
    .filter((chainCommand) => chainCommand !== "pnpm test:boundaries")
    .join(" && ");
  await rejectCmsFile(
    packagePath,
    JSON.stringify({ ...packageManifest, scripts: { ...scripts, check: unchecked } }),
    "cms.chain.incomplete",
  );
  await rejectCmsFile(
    packagePath,
    JSON.stringify({
      ...packageManifest,
      scripts: { ...scripts, check: `${scripts.check} && false || true` },
    }),
    "cms.chain.invalid",
  );
  await qualifyAdditionalComposition(root, cmsCommand);
  await runNode(cmsCommand, root);
} finally {
  await rm(root, { recursive: true, force: true });
}
