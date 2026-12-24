import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFile, cp, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { repositoryRoot, runNative, runNode } from "./command.ts";

export interface PluginAuthorRequest {
  readonly output: string;
  readonly node: string;
  readonly pnpm: string;
  readonly tools?: string;
  readonly source?: string;
}

export const digest = (bytes: Uint8Array): string => {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function readRecord(path: string): Promise<Record<string, unknown>> {
  const value: unknown = JSON.parse(await readFile(path, "utf8"));
  assert.ok(isRecord(value), `Expected an object in ${path}`);
  return value;
}

function text(value: unknown): string {
  assert.ok(typeof value === "string" && value.length > 0, "Expected nonempty profile text.");
  return value;
}

const fixture = join(repositoryRoot, "tests/fixtures/plugin-author");
const raw = await readRecord(join(fixture, "provenance.json"));
assert.ok(isRecord(raw.toolchain) && isRecord(raw.contract) && isRecord(raw.project));
assert.ok(isRecord(raw.project.lmu));
const provenance = {
  profile: text(raw.profile),
  archive: text(raw.archive),
  sha256: text(raw.sha256),
  kitManifestSha256: text(raw.kitManifestSha256),
  toolchain: {
    platform: text(raw.toolchain.platform),
    architecture: text(raw.toolchain.architecture),
    node: text(raw.toolchain.node),
    pnpm: text(raw.toolchain.pnpm),
  },
  contract: {
    name: text(raw.contract.name),
    archive: text(raw.contract.archive),
    sha256: text(raw.contract.sha256),
  },
  project: {
    profile: text(raw.project.profile),
    manifestSha256: text(raw.project.manifestSha256),
    lockSha256: text(raw.project.lockSha256),
    lmu: {
      version: text(raw.project.lmu.version),
      sha256: text(raw.project.lmu.sha256),
    },
  },
};
export const pluginAuthorProvenance = provenance;

/** Materialize one independent editable author; EF retains compilation and Host ownership. */
export async function qualifyPluginAuthor(request: PluginAuthorRequest) {
  assert.equal(process.platform, provenance.toolchain.platform);
  assert.equal(process.arch, provenance.toolchain.architecture);
  for (const path of [request.output, request.node, request.pnpm, request.tools, request.source]) {
    assert.ok(path === undefined || isAbsolute(path), "Plugin profile paths must be absolute.");
  }
  const { output, node, pnpm } = request;
  const selectedNode = await runNode(["--version"], repositoryRoot, [0], node);
  assert.equal(selectedNode.stdout.trim(), provenance.toolchain.node);
  await mkdir(output);
  const bin = join(output, "bin");
  await mkdir(bin);
  await symlink(node, join(bin, "node"));
  await symlink(pnpm, join(bin, "pnpm"));
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
  environment.PATH = `${bin}${delimiter}${environment.PATH ?? ""}`;
  const options = { environment, timeoutMs: 240_000 };
  const captured = join(output, provenance.archive);
  await copyFile(join(fixture, provenance.archive), captured);
  assert.equal(digest(await readFile(captured)), `sha256:${provenance.sha256}`);
  await copyFile(join(fixture, "provenance.json"), join(output, "provenance.json"));
  const kit = join(output, "kit");
  await mkdir(kit);
  await runNative("tar", ["-xzf", captured, "-C", kit], output, [0], options);
  const selectedPnpm = await runNative(pnpm, ["--version"], kit, [0], options);
  assert.equal(selectedPnpm.stdout.trim(), provenance.toolchain.pnpm);
  assert.equal(
    digest(await readFile(join(kit, "kit.json"))),
    `sha256:${provenance.kitManifestSha256}`,
  );
  const projectSource = join(kit, "project");
  assert.equal(
    digest(await readFile(join(projectSource, "project.json"))),
    `sha256:${provenance.project.manifestSha256}`,
  );
  const contract = join(kit, "archives", provenance.contract.archive);
  const contractDigest = `sha256:${provenance.contract.sha256}`;
  assert.equal(digest(await readFile(contract)), contractDigest);
  assert.equal(digest(await readFile(join(fixture, provenance.contract.archive))), contractDigest);
  const frozenLock = await readFile(join(kit, "pnpm-lock.yaml"));
  await runNative(
    pnpm,
    ["install", "--frozen-lockfile", "--ignore-scripts", "--ignore-pnpmfile"],
    kit,
    [0],
    options,
  );
  assert.deepEqual(await readFile(join(kit, "pnpm-lock.yaml")), frozenLock);
  const project = join(output, "author");
  const example = join(repositoryRoot, "examples/plugin-author");
  await mkdir(project);
  const metadata = await readRecord(join(example, "package.json"));
  assert.equal(metadata.packageManager, `pnpm@${provenance.toolchain.pnpm}`);
  // The generated ordinary project has no dependency on the template's workspace.
  await writeFile(
    join(project, "package.json"),
    JSON.stringify(
      {
        name: text(metadata.name),
        version: text(metadata.version),
        private: true,
        type: "module",
        packageManager: metadata.packageManager,
      },
      null,
      2,
    ),
  );
  await writeFile(join(project, "pnpm-workspace.yaml"), "packages: []\n");
  await copyFile(join(example, "tsconfig.json"), join(project, "tsconfig.json"));
  await cp(request.source ?? join(example, "src"), join(project, "src"), { recursive: true });
  await runNative(
    pnpm,
    ["add", "--save-dev", "--offline", "--ignore-scripts", "--ignore-pnpmfile", contract],
    project,
    [0],
    options,
  );
  for (const path of ["package.json", "output/index.d.ts", "output/index.js"]) {
    const [retained, installed] = await Promise.all([
      readFile(join(repositoryRoot, "fixtures/ef-document-review-contract", path)),
      readFile(join(project, "node_modules", provenance.contract.name, path)),
    ]);
    assert.deepEqual(retained, installed, `Private contract image differs from its owner: ${path}`);
  }
  const checked = await runNode(
    [
      join(kit, "node_modules/typescript/bin/tsc"),
      "--project",
      join(project, "tsconfig.json"),
      "--listFiles",
      "--pretty",
      "false",
    ],
    project,
    [0],
    node,
    options,
  );
  const tools = request.tools ?? join(output, "native-tools");
  await runNode([join(kit, "install-native-tools.mjs"), tools], kit, [0], node, options);
  const result = join(output, "result");
  const cli = join(kit, "review-author.mjs");
  await runNode(
    [cli, "--source", join(project, "src"), "--output", result, "--tools", tools],
    project,
    [0],
    node,
    options,
  );
  const evidence = await readRecord(join(result, "authoring-evidence.json"));
  assert.equal(evidence.status, "passed");
  assert.equal(evidence.profile, provenance.profile);
  assert.equal(evidence.kitManifest, `sha256:${provenance.kitManifestSha256}`);
  return {
    output,
    project,
    projectSource,
    kit,
    tools,
    result,
    cli,
    node,
    options,
    evidence,
    compilerFiles: checked.stdout,
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      output: { type: "string" },
      node: { type: "string", default: process.execPath },
      pnpm: { type: "string" },
      tools: { type: "string" },
      source: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help === true) {
    console.log(
      "pnpm plugin:author --output <new-directory> --node <node26> --pnpm <pnpm11.20> [--tools <native-tools>] [--source <author/src>]",
    );
  } else {
    assert.ok(
      values.output !== undefined &&
        values.output.length > 0 &&
        values.pnpm !== undefined &&
        values.pnpm.length > 0,
      "--output and --pnpm are required; see --help.",
    );
    const profile = await qualifyPluginAuthor({
      output: resolve(values.output),
      node: resolve(values.node),
      pnpm: resolve(values.pnpm),
      ...(values.tools === undefined ? {} : { tools: resolve(values.tools) }),
      ...(values.source === undefined ? {} : { source: resolve(values.source) }),
    });
    console.log(
      JSON.stringify({
        status: "passed",
        profile: provenance.profile,
        project: profile.project,
        projectSource: profile.projectSource,
        result: profile.result,
      }),
    );
  }
}
