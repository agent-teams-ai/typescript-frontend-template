import assert from "node:assert/strict";
import { cp, lstat, readFile, readdir, realpath } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { readGitInventory, repositoryRoot, runGit } from "./command.ts";
import {
  documentCopyPackageBase,
  documentIdentityForCopy,
  documentIdentityPath,
  sourceDocumentPrefix,
} from "./document-copy-identity.ts";
export { documentCopyPackageBase } from "./document-copy-identity.ts";

function escapeIdentity(token: string): string {
  return token.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/** Selected rewrite paths must stay within ordinary source/copy directories. */
export async function assertCopyPath(
  root: string,
  path: string,
  kind: "file" | "directory" = "file",
): Promise<void> {
  const parts = path.split("/");
  let current = root;
  for (const [index, part] of parts.entries()) {
    assert.ok(part !== "" && part !== "." && part !== "..");
    current = join(current, part);
    const entry = await lstat(current);
    const directory = index < parts.length - 1 || kind === "directory";
    assert.ok(
      !entry.isSymbolicLink() && (directory ? entry.isDirectory() : entry.isFile()),
      `Rename inputs require ordinary ${directory ? "directories" : "files"}: ${path}`,
    );
  }
}

function developmentIdentity(projectId: string): string {
  // A new product starts with distinct development identity. It must choose its own
  // publisher identifiers explicitly rather than inherit another product's release IDs.
  return (
    JSON.stringify(
      {
        id: projectId,
        channel: "development",
        name: `${projectId} Development`,
        release: {
          desktopBundleId: "org.example.document-studio",
          iosBundleIdentifier: "org.example.document-studio",
          androidPackage: "org.example.documentstudio",
          urlScheme: "example-document-studio",
        },
      },
      null,
      2,
    ) + "\n"
  );
}

interface CopyInventory {
  readonly sourceRoot: string;
  readonly includes: (path: string) => boolean;
  readonly projectId: string;
  readonly scope: string;
  readonly root: Record<string, unknown>;
  readonly workspaceRecords: readonly {
    readonly path: string;
    readonly manifest: Record<string, unknown>;
  }[];
  readonly names: readonly string[];
  readonly own: ReadonlySet<string>;
}

async function preparePackageReplacements(input: CopyInventory): Promise<Map<string, string>> {
  const { sourceRoot, includes, projectId, scope, root, workspaceRecords, names, own } = input;
  const workspaces = workspaceRecords.map((entry) => entry.manifest);
  for (const entry of [root, ...workspaces]) {
    for (const key of [
      "dependencies",
      "devDependencies",
      "peerDependencies",
      "optionalDependencies",
    ]) {
      const dependencies = entry[key];
      if (dependencies === undefined) {
        continue;
      }
      assert.ok(typeof dependencies === "object" && dependencies !== null);
      for (const name of Object.keys(dependencies)) {
        assert.ok(
          own.has(name) || !name.startsWith(scope),
          `The requested npm scope is already used by an external dependency: ${name}`,
        );
      }
    }
  }
  // Only a template with the managed Document identity owns these generated package prefixes.
  // Keep the previous immutable prefix for a fresh copy of an already renamed project.
  let previousPrefix: string | undefined;
  try {
    await lstat(join(sourceRoot, documentIdentityPath));
    assert.ok(includes(documentIdentityPath), "Selected copy must include the Document identity.");
    await assertCopyPath(sourceRoot, documentIdentityPath);
    const identity = await readFile(join(sourceRoot, documentIdentityPath), "utf8");
    previousPrefix = sourceDocumentPrefix(identity);
  } catch (error: unknown) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
    assert.ok(
      !names.some(
        (name) =>
          name.endsWith("/document-gm-contracts") || name.endsWith("-document-gm-contracts"),
      ),
      "The selected Document contracts require their managed identity file.",
    );
  }
  if (previousPrefix !== undefined && previousPrefix !== "") {
    for (const suffix of [
      "document",
      "document-contracts",
      "document-gm",
      "document-gm-contracts",
    ]) {
      const entry = workspaceRecords.find((record) => record.path === `packages/${suffix}`);
      assert.ok(entry !== undefined, `The managed Document package is missing: ${suffix}`);
      const name = entry.manifest.name;
      assert.equal(typeof name, "string");
      assert.equal(
        String(name).slice(String(name).indexOf("/") + 1),
        `${previousPrefix}${suffix}`,
        `The Document package name disagrees with the retained identity: ${suffix}`,
      );
    }
  }
  const nextPrefix =
    previousPrefix === undefined
      ? ""
      : documentCopyPackageBase(projectId, scope).slice(scope.length);
  const replacements = new Map<string, string>();
  for (const name of names) {
    const offset = name.indexOf("/") + 1;
    const original = name.slice(offset);
    const suffix =
      previousPrefix !== undefined && previousPrefix !== "" && original.startsWith(previousPrefix)
        ? original.slice(previousPrefix.length)
        : original;
    assert.notEqual(suffix, "", "A copied workspace package must retain a name suffix.");
    const renamed = `${scope}${nextPrefix}${suffix}`;
    assert.ok(
      /^@[a-z0-9][a-z0-9-]{0,62}\/[a-z0-9][a-z0-9._~-]*$/u.test(renamed) &&
        Buffer.byteLength(renamed, "utf8") <= 214,
      `The copied package name is invalid or too long: ${renamed}`,
    );
    replacements.set(name, renamed);
  }
  const copiedNames = new Set([`${scope}${projectId}`, ...replacements.values()]);
  assert.equal(copiedNames.size, own.size, "Project and workspace package names must be distinct.");
  return replacements;
}

/** Derive identity from manifests so a retained copy never rewrites this algorithm. */
export async function prepareConsumerIdentity(
  sourceRoot: string,
  projectId: string,
  scope: string,
  includes: (path: string) => boolean,
): Promise<(bytes: string, path: string) => string> {
  const manifest = async (path: string): Promise<Record<string, unknown>> => {
    assert.ok(includes(path), `Selected copy requires a maintained manifest: ${path}`);
    await assertCopyPath(sourceRoot, path);
    const value: unknown = JSON.parse(await readFile(join(sourceRoot, path), "utf8"));
    assert.ok(typeof value === "object" && value !== null && !Array.isArray(value));
    return Object.fromEntries(Object.entries(value));
  };
  await assertCopyPath(sourceRoot, "packages", "directory");
  const root = await manifest("package.json");
  assert.equal(typeof root.name, "string");
  const rootName = String(root.name);
  const sourceProject = rootName.slice(rootName.lastIndexOf("/") + 1);
  const directories = ["packages"];
  try {
    await lstat(join(sourceRoot, "apps"));
    await assertCopyPath(sourceRoot, "apps", "directory");
    directories.push("apps");
  } catch (error: unknown) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
  }
  const workspaceRecords = await Promise.all(
    (
      await Promise.all(
        directories.map(async (directory) =>
          (await readdir(join(sourceRoot, directory), { withFileTypes: true })).map((entry) => ({
            directory,
            entry,
          })),
        ),
      )
    )
      .flat()
      .filter(
        ({ directory, entry }) =>
          includes(`${directory}/${entry.name}`) && (entry.isDirectory() || entry.isSymbolicLink()),
      )
      .map(async ({ directory, entry }) => {
        const path = `${directory}/${entry.name}`;
        await assertCopyPath(sourceRoot, path, "directory");
        return { path, manifest: await manifest(`${path}/package.json`) };
      }),
  );
  const workspaces = workspaceRecords.map((entry) => entry.manifest);
  const names = workspaces.map((entry) => {
    assert.ok(typeof entry.name === "string" && /^@[^/]+\/[^/]+$/u.test(entry.name));
    return entry.name;
  });
  const own = new Set([rootName, ...names]);
  assert.ok(
    names.length > 0 && own.size === names.length + 1,
    "Expected distinct maintained workspace packages.",
  );
  const replacements = await preparePackageReplacements({
    sourceRoot,
    includes,
    projectId,
    scope,
    root,
    workspaceRecords,
    names,
    own,
  });
  return (bytes, path) => {
    if (path === "product-identity.json") {
      return developmentIdentity(projectId);
    }
    if (path === documentIdentityPath) {
      return documentIdentityForCopy(bytes, projectId, scope);
    }
    const selected = new Map(replacements);
    if (path === "package.json") {
      selected.set(rootName, `${scope}${projectId}`);
    }
    if (path === "architecture/foundation/dependency-declarations.yaml") {
      for (const name of names) {
        selected.set(name.slice(0, name.indexOf("/") + 1), scope);
      }
    }
    const tokens = [...selected.keys()].toSorted((a, b) => b.length - a.length);
    const pattern = new RegExp(
      `(?:${tokens.map((token) => `${escapeIdentity(token)}${token.endsWith("/") ? "" : "(?![a-zA-Z0-9._-])"}`).join("|")})`,
      "gu",
    );
    const renamed = bytes.replace(pattern, (token) => {
      const replacement = selected.get(token);
      assert.notEqual(replacement, undefined);
      return String(replacement);
    });
    const field =
      path === "foundation.config.yaml"
        ? "id"
        : path === "architecture/foundation/scaffolding.yaml"
          ? "projectId"
          : undefined;
    if (field === undefined) {
      return renamed;
    }
    const projectField = new RegExp(
      `^([\\t ]*${field}:[\\t ]*)(?:${escapeIdentity(sourceProject)}|${escapeIdentity(JSON.stringify(sourceProject))})([\\t ]*)$`,
      "mu",
    );
    assert.match(
      renamed,
      projectField,
      `The owned project identity must match its package: ${path}`,
    );
    return renamed.replace(
      projectField,
      (_match: string, prefix: string, suffix: string) =>
        `${prefix}${JSON.stringify(projectId)}${suffix}`,
    );
  };
}

/** Inspect source selection before creating a destination; never rewrite its index or bytes. */
export async function prepareConsumerCopy(persistent = false, sourceRoot = repositoryRoot) {
  const excluded = new Set([
    ".git",
    "node_modules",
    ".qualification",
    ".foundation",
    ".agent-teams-local",
    ".foundation-retired-evidence-",
    ".cache",
    "coverage",
    "dist",
  ]);
  const metadata = await lstat(join(sourceRoot, ".git")).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return;
    }
    throw error;
  });
  let selected: Set<string> | undefined;
  if (metadata !== undefined) {
    const root = await runGit(["rev-parse", "--show-toplevel"], sourceRoot);
    assert.equal(
      await realpath(root.stdout.replace(/\n$/u, "")),
      await realpath(sourceRoot),
      "The copy source must be its Git working tree root.",
    );
    const untracked = await readGitInventory("untracked", sourceRoot);
    if (persistent) {
      assert.equal(
        untracked.length,
        0,
        "Permanent copies require no nonignored untracked files. Stage or commit maintained project files; remove or ignore local files before template:copy.",
      );
    }
    const index = await readGitInventory("tracked", sourceRoot);
    const tracked = index.map((entry) => {
      const boundary = entry.indexOf("\t");
      const [mode, , stage] = entry.slice(0, boundary).split(" ");
      const path = entry.slice(boundary + 1);
      assert.ok(
        boundary > 0 && ["100644", "100755", "120000"].includes(String(mode)),
        `Unsupported Git index mode ${mode} at ${path}. Gitlinks cannot be copied; replace the submodule with maintained files before copying.`,
      );
      assert.equal(stage, "0", `Resolve the Git index conflict before copying: ${path}`);
      return path;
    });
    selected = new Set([""]);
    for (const path of [...tracked, ...untracked]) {
      const parts = path.split("/");
      for (let length = 1; length <= parts.length; length += 1) {
        selected.add(parts.slice(0, length).join("/"));
      }
    }
  }
  const includes = (path: string): boolean =>
    path !== "apps/universal/expo-env.d.ts" &&
    path !== "apps/universal/.expo" &&
    !path.startsWith("apps/universal/.expo/") &&
    path.split("/").every((part) => !excluded.has(part)) &&
    (selected === undefined || selected.has(path));
  // A portable source without Git retains its explicit directory-copy contract.
  const copy = async (destination: string, omittedPaths: readonly string[] = []): Promise<void> => {
    const omitted = new Set([".docs-protocol/cache", ...omittedPaths]);
    await cp(sourceRoot, destination, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (source) => {
        const parts = relative(sourceRoot, source).split(sep);
        const path = parts.join("/");
        return !omitted.has(path) && includes(path);
      },
    });
  };
  return { copy, includes };
}

/** Each qualification owns a fresh external directory; local authority is never rewritten. */
export async function copyConsumer(
  destination: string,
  omittedPaths: readonly string[] = [],
): Promise<void> {
  await (await prepareConsumerCopy()).copy(destination, omittedPaths);
}
