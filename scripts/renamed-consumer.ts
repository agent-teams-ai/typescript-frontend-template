import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { docsInfoV2, docsInitApply, docsInitPlan } from "@agent-teams/docs-protocol";
import {
  assertCopyPath,
  documentCopyPackageBase,
  prepareConsumerCopy,
  prepareConsumerIdentity,
} from "./copy-consumer.ts";
import {
  createCopyDestination,
  createTemporaryCopyDestination,
  finishCopyDestination,
} from "./copy-receipt.ts";
import {
  consumerQualificationTimeoutMs,
  qualifyConsumerInstall,
  repositoryRoot,
  runGit,
  runNode,
  runPnpm,
} from "./command.ts";
import { inspectManagedCopySource } from "./managed-copy-source.ts";

/** The port-property lint rule must run in the independent copy. */
async function qualifyPortSignatureLint(root: string): Promise<void> {
  const relativePath = "packages/document-contracts/src/features/document/application/api.ts";
  await assertCopyPath(root, relativePath);
  const path = join(root, relativePath);
  const original = await readFile(path, "utf8");
  const property = "readonly load: () => Promise<ReadDocumentResult>;";
  assert.ok(original.includes(property));
  await writeFile(path, original.replace(property, "load(): Promise<ReadDocumentResult>;"));
  try {
    const rejected = await runPnpm(["lint"], root, [1]);
    assert.match(`${rejected.stdout}\n${rejected.stderr}`, /method-signature-style/u);
    process.stdout.write("Ports: unsafe method signature rejected by native lint\n");
  } finally {
    await writeFile(path, original);
  }
}

const copyArguments = process.argv.slice(2);
const persistent = copyArguments[0] === "--persistent";
if (persistent) {
  copyArguments.shift();
}
if (copyArguments[0] === "--") {
  copyArguments.shift();
}
assert.ok(
  copyArguments.length === 3 || (!persistent && copyArguments.length === 0),
  "Usage: pnpm template:copy -- /absolute/new-directory project-id @scope/",
);
const [destination, requestedProject, requestedScope] = copyArguments;
const managedSource = await inspectManagedCopySource();

const authoringPath = ".docs-protocol/document-authoring.yaml";
const indexPaths = ["docs/README.md", "docs/decisions/README.md"];
const createdDocs = [authoringPath, ...indexPaths];
if (managedSource !== undefined) {
  createdDocs.unshift(managedSource.skillPath);
}
const omittedDocs = [...createdDocs, ...(managedSource?.omittedPaths ?? [])];
const sourceInfo = await docsInfoV2({
  consumerRoot: repositoryRoot,
  profilePath: managedSource?.profilePath ?? "docs.config.yaml",
});
assert.ok(
  sourceInfo.exitCode === 0 &&
    sourceInfo.envelope.outcome === "success" &&
    sourceInfo.envelope.diagnostics.length === 0,
  "Portable Docs source must have valid native authority before rename.",
);
const qualifyStarter =
  destination === undefined &&
  sourceInfo.envelope.result.projectId === "typescript-frontend-template";
const sourcePlan = await docsInitPlan({
  consumerRoot: repositoryRoot,
  projectId: sourceInfo.envelope.result.projectId,
  ownerId: "architecture",
});
// Native init owns its fixed targets. The managed owner has already checked its
// exact skill and route; only those assets and the consumer-owned indexes differ.
const sourceConflicts = new Map<string, string>(
  indexPaths.map((path) => [path, "PORTABLE_BOOTSTRAP_CONFLICT"]),
);
if (managedSource !== undefined) {
  sourceConflicts.set(managedSource.skillPath, "PORTABLE_BOOTSTRAP_CONFLICT");
  sourceConflicts.set("AGENTS.md", "PORTABLE_BOOTSTRAP_INVALID_AGENTS_MARKERS");
}
assert.ok(
  sourcePlan.files.length === 17 &&
    sourcePlan.files.every(
      (file) =>
        file.writeState === "current" ||
        (sourceConflicts.has(file.path) &&
          file.ownership === (file.path === "AGENTS.md" ? "managed-block" : "create-only") &&
          file.writeState === "blocked"),
    ) &&
    sourcePlan.issues.every((issue) => sourceConflicts.get(issue.path) === issue.code),
  "Portable Docs source contains unreviewed bootstrap changes.",
);
const indexes = await Promise.all(
  indexPaths.map(async (path) => {
    const target = join(repositoryRoot, path);
    assert.ok((await lstat(target)).isFile());
    return { path, bytes: await readFile(target) };
  }),
);

let canonicalDestination: string | undefined;
if (destination !== undefined) {
  assert.ok(isAbsolute(destination), "The copy destination must be absolute.");
  const destinationParent = await realpath(dirname(destination));
  canonicalDestination = join(destinationParent, basename(destination));
  const fromSource = relative(await realpath(repositoryRoot), canonicalDestination);
  assert.ok(
    fromSource.split(sep)[0] === ".." || isAbsolute(fromSource),
    "The copy destination must be outside its source.",
  );
  await assert.rejects(
    lstat(canonicalDestination),
    { code: "ENOENT" },
    "The copy destination must not exist.",
  );
  assert.ok(
    requestedProject !== undefined && /^[a-z][a-z0-9-]{0,62}$/u.test(requestedProject),
    "Use a lowercase project ID of at most 63 letters, digits and hyphens.",
  );
  assert.ok(
    requestedScope !== undefined && /^@[a-z0-9][a-z0-9-]{0,62}\/$/u.test(requestedScope),
    "Use a lowercase npm scope ending with /, such as @acme/.",
  );
}

const copySelection = await prepareConsumerCopy(destination !== undefined);
const rewritePaths = [
  "package.json",
  "product-identity.json",
  "toolchain.config.json",
  "pnpm-workspace.yaml",
  "foundation.config.yaml",
  "architecture/package-catalog.yaml",
  "architecture/foundation/scaffolding.yaml",
  "architecture/foundation/source-dependencies.yaml",
  "architecture/foundation/dependency-declarations.yaml",
];
const rewriteRoots = ["packages", "apps", "tokens", "scripts", "tests"];
const topologyPath = "architecture/foundation/quality-source-topology.json";
for (const path of [...rewritePaths, topologyPath]) {
  await assertCopyPath(repositoryRoot, path);
}
for (const path of rewriteRoots) {
  await assertCopyPath(repositoryRoot, path, "directory");
}

// This is a real managed fixture checked by the same public owner before one
// damaged asset. A controller/runtime failure cannot satisfy the negative test.
if (!persistent && managedSource !== undefined) {
  const fixture = await mkdtemp(join(tmpdir(), "managed-copy-refusal-"));
  try {
    await copySelection.copy(fixture);
    await runGit(["init"], fixture);
    await runGit(["add", "--", "."], fixture);
    await symlink(join(repositoryRoot, "node_modules"), join(fixture, "node_modules"), "junction");
    await runNode(
      [join(fixture, "scripts/managed-copy-source.ts")],
      fixture,
      [0],
      managedSource.controller,
    );
    const skill = join(fixture, managedSource.skillPath);
    await writeFile(
      skill,
      `${await readFile(skill, "utf8")}\nDamaged managed asset qualification control.\n`,
    );
    const protectedPaths = [
      ...new Set([...omittedDocs, "AGENTS.md", "package.json", "pnpm-lock.yaml"]),
    ];
    const preimages = await Promise.all(
      protectedPaths.map((path) => readFile(join(fixture, path))),
    );
    const rejected = await runNode(
      [join(fixture, "scripts/renamed-consumer.ts")],
      fixture,
      [1],
      managedSource.controller,
    );
    assert.match(rejected.stderr, /DOCS_CONSUMER_UNKNOWN_MANAGED_ASSET/u);
    assert.ok(rejected.stderr.includes(`"subject":"${managedSource.skillPath}"`));
    assert.match(rejected.stdout, /"role":"managed-source-controller","node":"26\.12\.1"/u);
    assert.doesNotMatch(rejected.stderr, /ERR_ACCESS_DENIED|Set TEMPLATE_DOCS_NODE26_EXECUTABLE/u);
    for (const [offset, path] of protectedPaths.entries()) {
      assert.deepEqual(await readFile(join(fixture, path)), preimages[offset]);
    }
    process.stdout.write(
      "Managed damaged-asset refusal: actual native diagnostic and source preservation PASS\n",
    );
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
}

const identity = randomUUID();
const projectId = requestedProject ?? `qualification-${identity}`;
const scope = requestedScope ?? `@qualification-${identity}/`;
const replaceIdentity = await prepareConsumerIdentity(
  repositoryRoot,
  projectId,
  scope,
  copySelection.includes,
);
const cancellation = new AbortController();
let cancellationStatus: number | undefined;
const cancel = (status: number) => {
  cancellationStatus ??= status;
  cancellation.abort();
};
const interrupt = () => {
  cancel(130);
};
const terminate = () => {
  cancel(143);
};
process.on("SIGINT", interrupt);
process.on("SIGTERM", terminate);
let ownedCopy: Awaited<ReturnType<typeof createCopyDestination>> | undefined;
let completed = false;
let copyReceipt: string | undefined;
let operationFailure: { readonly cause: unknown } | undefined;
const rewrittenFiles: string[] = [];
try {
  // Only a successfully created directory belongs to this operation. Keep the
  // signal owner installed until active work settles and cleanup completes.
  ownedCopy =
    canonicalDestination === undefined
      ? await createTemporaryCopyDestination(join(tmpdir(), "renamed-foundation-consumer-"))
      : await createCopyDestination(canonicalDestination);
  const root = ownedCopy.root;
  cancellation.signal.throwIfAborted();
  await copySelection.copy(root, omittedDocs);
  cancellation.signal.throwIfAborted();
  if (managedSource !== undefined) {
    await writeFile(join(root, "AGENTS.md"), managedSource.agentsBytes);
    await writeFile(join(root, "package.json"), managedSource.manifestBytes);
  }
  const qualify = async (script: string): Promise<void> => {
    await runPnpm([script], root, [0], { timeoutMs: consumerQualificationTimeoutMs });
  };
  const rewrite = async (path: string): Promise<void> => {
    await assertCopyPath(root, path);
    const bytes = await readFile(join(root, path), "utf8");
    const renamed = replaceIdentity(bytes, path);
    // Scoped imports can move across external keys when the package scope changes.
    if (path.startsWith("apps/") && path.endsWith("/package.json") && bytes !== renamed) {
      const manifest = JSON.parse(renamed) as Record<string, Record<string, string>>;
      for (const key of [
        "dependencies",
        "devDependencies",
        "peerDependencies",
        "optionalDependencies",
      ]) {
        const entries = manifest[key];
        if (entries !== undefined) {
          manifest[key] = Object.fromEntries(
            Object.entries(entries).toSorted(([a], [b]) => a.localeCompare(b)),
          );
        }
      }
      await writeFile(join(root, path), JSON.stringify(manifest, null, 2) + "\n");
    } else {
      await writeFile(join(root, path), renamed);
    }
    if (path === "toolchain.config.json" || path.endsWith(".ts") || path.endsWith(".tsx")) {
      rewrittenFiles.push(path);
    }
  };
  const walk = async (path: string): Promise<void> => {
    await assertCopyPath(root, path, "directory");
    for (const entry of await readdir(join(root, path), { withFileTypes: true })) {
      const target = join(path, entry.name);
      if (entry.isDirectory()) {
        if (!["dist", ".expo", "node_modules"].includes(entry.name)) {
          await walk(target);
        }
      } else if (entry.isFile() && /\.(?:json|yaml|ts|tsx)$/.test(entry.name)) {
        await rewrite(target);
      }
    }
  };
  // Only these owned architecture inputs change identity. Native state and
  // evidence elsewhere in architecture must never enter blanket replacement.
  for (const path of rewritePaths) {
    await rewrite(path);
  }
  for (const path of rewriteRoots) {
    await walk(path);
  }
  cancellation.signal.throwIfAborted();
  await qualifyConsumerInstall(root);
  cancellation.signal.throwIfAborted();
  const actualRuntime = await runPnpm(["exec", "node", "-p", "process.versions.node"], root);
  cancellation.signal.throwIfAborted();
  assert.equal(actualRuntime.stdout.trim(), process.versions.node);
  process.stdout.write(
    `${JSON.stringify({ role: "portable-consumer", node: actualRuntime.stdout.trim() })}\n`,
  );
  const initInput = { consumerRoot: root, projectId, ownerId: "architecture" };
  const initPlan = await docsInitPlan(initInput);
  assert.equal(initPlan.writeState, "preview");
  assert.deepEqual(initPlan.issues, []);
  assert.equal(initPlan.files.length, 17);
  assert.ok(
    initPlan.files.every(
      (file) =>
        file.writeState === "current" ||
        (file.ownership === "create-only" &&
          file.writeState === "create" &&
          createdDocs.includes(file.path)) ||
        (managedSource !== undefined &&
          file.path === "AGENTS.md" &&
          file.ownership === "managed-block" &&
          file.writeState === "replace"),
    ),
    "The copy may initialize only its selected absent Docs files and exact managed route.",
  );
  assert.deepEqual(
    initPlan.files.filter((file) => file.writeState === "create").map((file) => file.path),
    createdDocs,
  );
  assert.deepEqual(
    initPlan.files.filter((file) => file.writeState === "replace").map((file) => file.path),
    managedSource === undefined ? [] : ["AGENTS.md"],
  );
  process.stdout.write(`${JSON.stringify({ projectId, docsInitPlan: initPlan })}\n`);
  cancellation.signal.throwIfAborted();
  const initReceipt = await docsInitApply({
    ...initInput,
    expectedPlanDigest: initPlan.planDigest,
  });
  cancellation.signal.throwIfAborted();
  assert.ok(
    "receiptOutcome" in initReceipt &&
      initReceipt.writeState === "applied" &&
      initReceipt.receiptOutcome === "applied",
    "The copy requires an actual applied native Docs init receipt.",
  );
  assert.equal(initReceipt.planDigest, initPlan.planDigest);
  assert.deepEqual(initReceipt.issues, []);
  process.stdout.write(`${JSON.stringify({ projectId, docsInitReceipt: initReceipt })}\n`);
  // Explicit navigation is consumer-owned. Preserve these exact reviewed indexes
  // after native init; native state, receipts and journals never enter this edit.
  for (const index of indexes) {
    await writeFile(join(root, index.path), index.bytes);
    assert.deepEqual(await readFile(join(root, index.path)), index.bytes);
  }
  cancellation.signal.throwIfAborted();
  await runPnpm(["clean"], root);
  cancellation.signal.throwIfAborted();
  await runPnpm(["identity:build"], root);
  cancellation.signal.throwIfAborted();
  await runPnpm(["exec", "stack-toolchain", "fix", "--", ...rewrittenFiles], root);
  cancellation.signal.throwIfAborted();
  await assertCopyPath(root, topologyPath);
  await runPnpm(["quality:topology:write"], root);
  cancellation.signal.throwIfAborted();
  await qualify("check:fast");
  cancellation.signal.throwIfAborted();
  if (qualifyStarter) {
    await qualifyPortSignatureLint(root);
  }
  cancellation.signal.throwIfAborted();
  await qualify("frontend:check");
  cancellation.signal.throwIfAborted();
  await qualify("test");
  cancellation.signal.throwIfAborted();
  await qualify("foundation:check");
  cancellation.signal.throwIfAborted();
  await qualify("foundation:assert-dev-only");
  cancellation.signal.throwIfAborted();
  await qualify("foundation:assert-registry");
  cancellation.signal.throwIfAborted();
  await qualify("test:packed");
  cancellation.signal.throwIfAborted();
  await qualify("test:boundaries");
  cancellation.signal.throwIfAborted();
  process.stdout.write(
    `${projectId} ${scope}: native Docs init, lock, frozen install, full source checks and installed consumers PASS\n`,
  );
  if (qualifyStarter) {
    cancellation.signal.throwIfAborted();
    const { qualifyGrowth } = await import("./growth-consumer.ts");
    await qualifyGrowth(root, documentCopyPackageBase(projectId, scope), projectId);
    cancellation.signal.throwIfAborted();
  }
  // Only a destination created by this invocation can receive a new receipt.
  copyReceipt = destination === undefined ? undefined : await ownedCopy.record();
  cancellation.signal.throwIfAborted();
  completed = true;
} catch (cause) {
  operationFailure = { cause };
  if (cancellationStatus === undefined) {
    throw cause;
  }
} finally {
  try {
    const cleanup = await finishCopyDestination(
      ownedCopy,
      destination === undefined || !completed || cancellation.signal.aborted,
      operationFailure,
    );
    if (cleanup === "preserved") {
      process.stderr.write(
        "Copy root identity was lost; inspect the destination and any moved copy before retrying.\n",
      );
      if (completed && destination !== undefined && !cancellation.signal.aborted) {
        completed = false;
        process.exitCode = 1;
      }
    }
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", terminate);
    if (cancellationStatus !== undefined) {
      process.exitCode = cancellationStatus;
    }
  }
}
if (
  completed &&
  destination !== undefined &&
  !cancellation.signal.aborted &&
  ownedCopy !== undefined
) {
  process.stdout.write(`Portable project retained at ${ownedCopy.root}\n`);
  if (copyReceipt !== undefined) {
    process.stdout.write(`Copy snapshot receipt: ${copyReceipt}\n`);
  }
}
