import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

const directory = ".template-copy-receipts";
const scope = "starter-managed-files-v1";
const kind = "local-copy-snapshot";
const marker =
  /^copy-([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.json$/u;
const maximumFileBytes = 16 * 1024 * 1024;

// Fixed names, never a traversal of product files. A digest is still a fingerprint.
const managedPaths = [
  "AGENTS.md",
  "package.json",
  "pnpm-workspace.yaml",
  "pnpm-lock.yaml",
  "tsconfig.json",
  "toolchain.config.json",
  "architecture/feature-module-standard.json",
  "architecture/consumer-module-standard.json",
  "apps/universal/package.json",
  "apps/universal/composition/createDocumentApi.ts",
  "packages/document-contracts/src/features/document/application/api.ts",
  "packages/document-gm-contracts/src/features/document/contracts/identity.ts",
] as const;

type Receipt = {
  readonly schemaVersion: 1;
  readonly kind: typeof kind;
  readonly scope: typeof scope;
  readonly digest: string;
  readonly sourceRevision: "unknown";
};

export type CopyReceiptInspection =
  | { readonly status: "unknown"; readonly reason: "no-receipt" | "invalid-receipt" }
  | { readonly status: "ambiguous"; readonly reason: "multiple-receipts" }
  | { readonly status: "matches" | "changed"; readonly sourceRevision: "unknown" };

function missing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Never follow an existing link on a selected path, including its ancestors. */
async function ordinaryFile(root: string, path: string): Promise<boolean> {
  let current = root;
  const rootInfo = await lstat(root);
  assert.ok(rootInfo.isDirectory() && !rootInfo.isSymbolicLink(), "Copy root must be a directory.");
  const parts = path.split("/");
  for (const [index, part] of parts.entries()) {
    assert.ok(part !== "" && part !== "." && part !== "..");
    current = join(current, part);
    let info;
    try {
      info = await lstat(current);
    } catch (error: unknown) {
      if (missing(error)) {
        return false;
      }
      throw error;
    }
    assert.ok(!info.isSymbolicLink(), `Copy snapshot refuses a symlink: ${path}`);
    assert.ok(
      index === parts.length - 1 ? info.isFile() : info.isDirectory(),
      `Copy snapshot requires an ordinary file: ${path}`,
    );
  }
  return true;
}

export interface StableCopyFile {
  readonly bytes: Uint8Array;
  readonly mode: number;
}

/** Bound reads and notice replacement or modification while a file is read. */
export async function readStableCopyFile(
  root: string,
  path: string,
): Promise<StableCopyFile | undefined> {
  if (!(await ordinaryFile(root, path))) {
    return;
  }
  // Windows does not expose POSIX no-follow behavior. The new destination is
  // exclusively owned by the copy operation; paths are also checked twice.
  const flags = constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW);
  const file = await open(join(root, path), flags);
  try {
    const before = await file.stat({ bigint: true });
    assert.ok(
      before.isFile() && before.size <= BigInt(maximumFileBytes),
      `Invalid copy input: ${path}`,
    );
    const bytes = Buffer.alloc(Number(before.size));
    let offset = 0;
    while (offset < bytes.length) {
      const part = await file.read(bytes, offset, bytes.length - offset, offset);
      assert.ok(part.bytesRead > 0, `Copy input changed while reading: ${path}`);
      offset += part.bytesRead;
    }
    const after = await file.stat({ bigint: true });
    const atPath = await lstat(join(root, path), { bigint: true });
    assert.ok(await ordinaryFile(root, path), `Copy input disappeared: ${path}`);
    assert.ok(
      before.dev === after.dev &&
        before.ino === after.ino &&
        before.size === after.size &&
        before.mode === after.mode &&
        before.mtimeNs === after.mtimeNs &&
        before.ctimeNs === after.ctimeNs &&
        after.dev === atPath.dev &&
        after.ino === atPath.ino &&
        after.mode === atPath.mode &&
        after.size === atPath.size &&
        after.mtimeNs === atPath.mtimeNs &&
        after.ctimeNs === atPath.ctimeNs,
      `Copy input changed while reading: ${path}`,
    );
    return { bytes, mode: Number(before.mode & 0o777n) };
  } finally {
    await file.close();
  }
}

async function digestOnce(root: string): Promise<string> {
  const entries = [];
  for (const path of managedPaths) {
    const file = await readStableCopyFile(root, path);
    entries.push(
      file === undefined
        ? { path, state: "absent" }
        : {
            path,
            state: "file",
            size: file.bytes.byteLength,
            digest: createHash("sha256").update(file.bytes).digest("hex"),
          },
    );
  }
  return `sha256:${createHash("sha256").update(JSON.stringify({ scope, entries })).digest("hex")}`;
}

async function stableDigest(root: string): Promise<string> {
  const first = await digestOnce(root);
  assert.equal(await digestOnce(root), first, "Copy inputs changed while creating a snapshot.");
  return first;
}

async function receiptDirectory(root: string, create: boolean): Promise<boolean> {
  const rootInfo = await lstat(root);
  assert.ok(rootInfo.isDirectory() && !rootInfo.isSymbolicLink(), "Copy root must be a directory.");
  const path = join(root, directory);
  if (create) {
    try {
      await mkdir(path);
    } catch (error: unknown) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) {
        throw error;
      }
    }
  }
  try {
    const info = await lstat(path);
    assert.ok(
      info.isDirectory() && !info.isSymbolicLink(),
      "Copy receipt directory must be ordinary.",
    );
    return true;
  } catch (error: unknown) {
    if (missing(error)) {
      return false;
    }
    throw error;
  }
}

async function recordCopyReceipt(root: string, id: string): Promise<string> {
  assert.match(`copy-${id}.json`, marker, "Invalid copy receipt identity.");
  assert.ok(await ordinaryFile(root, "package.json"), "Copy snapshot requires package.json.");
  assert.ok(
    await ordinaryFile(root, "pnpm-workspace.yaml"),
    "Copy snapshot requires pnpm-workspace.yaml.",
  );
  const receipt: Receipt = {
    schemaVersion: 1,
    kind,
    scope,
    digest: await stableDigest(root),
    sourceRevision: "unknown",
  };
  assert.ok(await receiptDirectory(root, true));
  const relative = `${directory}/copy-${id}.json`;
  const file = await open(join(root, relative), "wx", 0o600);
  try {
    await file.writeFile(`${JSON.stringify(receipt, null, 2)}\n`);
  } finally {
    await file.close();
  }
  return relative;
}

async function bindCreatedDestination(root: string) {
  const created = await lstat(root, { bigint: true });
  assert.ok(
    created.isDirectory() && !created.isSymbolicLink(),
    "Created copy root must be ordinary.",
  );
  assert.notEqual(created.ino, 0n, "Created copy root has no stable identity.");
  let attempted = false;
  let lost = false;
  const ownsRoot = async (): Promise<boolean> => {
    if (lost) {
      return false;
    }
    let current;
    try {
      current = await lstat(root, { bigint: true });
    } catch (error: unknown) {
      if (missing(error)) {
        lost = true;
        return false;
      }
      throw error;
    }
    lost =
      !current.isDirectory() ||
      current.isSymbolicLink() ||
      current.dev !== created.dev ||
      current.ino !== created.ino;
    return !lost;
  };
  return {
    root,
    owns: ownsRoot,
    async record(id = randomUUID()): Promise<string> {
      assert.ok(!attempted, "Copy receipt was already attempted.");
      attempted = true;
      assert.ok(await ownsRoot(), "Created copy root was replaced or disappeared.");
      return recordCopyReceipt(root, id);
    },
    async discard(): Promise<"removed" | "preserved"> {
      if (!(await ownsRoot())) {
        return "preserved";
      }
      // Exclusive control of the destination and ancestors remains required:
      // an identity check followed by pathname removal is not atomic.
      await rm(root, { recursive: true });
      return "removed";
    },
  };
}

/** The write capability exists only after this call creates a fresh destination. */
export async function createCopyDestination(root: string) {
  await mkdir(root);
  return bindCreatedDestination(root);
}

/** A temporary qualification copy has the same custody rules. */
export async function createTemporaryCopyDestination(prefix: string) {
  return bindCreatedDestination(await mkdtemp(prefix));
}

/** The same finalizer is used by copy orchestration and its synthetic tests. */
export async function finishCopyDestination(
  destination: Awaited<ReturnType<typeof createCopyDestination>> | undefined,
  discard: boolean,
  operationFailure?: { readonly cause: unknown },
): Promise<"not-created" | "retained" | "removed" | "preserved"> {
  try {
    if (destination === undefined) {
      return "not-created";
    }
    if (discard) {
      return await destination.discard();
    }
    return (await destination.owns()) ? "retained" : "preserved";
  } catch (cleanupCause) {
    if (operationFailure !== undefined) {
      throw new AggregateError(
        [operationFailure.cause, cleanupCause],
        "Copy operation and cleanup both failed.",
        { cause: cleanupCause },
      );
    }
    throw cleanupCause;
  }
}

function parseReceipt(value: unknown): Receipt | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return;
  }
  const input = Object.fromEntries(Object.entries(value));
  if (
    Object.keys(input).toSorted().join(",") !== "digest,kind,schemaVersion,scope,sourceRevision" ||
    input.schemaVersion !== 1 ||
    input.kind !== kind ||
    input.scope !== scope ||
    input.sourceRevision !== "unknown" ||
    typeof input.digest !== "string" ||
    !/^sha256:[0-9a-f]{64}$/u.test(input.digest)
  ) {
    return;
  }
  return { schemaVersion: 1, kind, scope, digest: input.digest, sourceRevision: "unknown" };
}

/** Read-only comparison. A match is not a source identity or authorization. */
export async function inspectCopyReceipt(
  root: string,
  id?: string,
): Promise<CopyReceiptInspection> {
  if (id !== undefined) {
    assert.match(`copy-${id}.json`, marker, "Invalid copy receipt identity.");
  }
  if (!(await receiptDirectory(root, false))) {
    return { status: "unknown", reason: "no-receipt" };
  }
  const names = (await readdir(join(root, directory))).filter((name) => marker.test(name));
  if (id === undefined && names.length > 1) {
    return { status: "ambiguous", reason: "multiple-receipts" };
  }
  const selected = id === undefined ? names[0] : `copy-${id}.json`;
  if (selected === undefined || !names.includes(selected)) {
    return { status: "unknown", reason: "no-receipt" };
  }
  const file = await readStableCopyFile(root, `${directory}/${selected}`);
  if (file === undefined || file.bytes.byteLength > 2048) {
    return { status: "unknown", reason: "invalid-receipt" };
  }
  let receipt;
  try {
    receipt = parseReceipt(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(file.bytes)) as unknown,
    );
  } catch {
    return { status: "unknown", reason: "invalid-receipt" };
  }
  if (receipt === undefined) {
    return { status: "unknown", reason: "invalid-receipt" };
  }
  return {
    status: (await stableDigest(root)) === receipt.digest ? "matches" : "changed",
    sourceRevision: "unknown",
  };
}
