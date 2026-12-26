import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { createProcessExecutor, type ProcessExecutor, type Request } from "node-or-bun";
import { createNodeProcessAdapter } from "node-or-bun/node";
import { fileURLToPath } from "node:url";

export const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const adapter = createNodeProcessAdapter();
const executor = createProcessExecutor(adapter);

export interface CommandOptions {
  readonly environment?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
}

async function executeNative(
  selected: ProcessExecutor,
  request: Request,
  acceptedCodes: readonly number[],
) {
  const cancellation = new AbortController();
  const cancel = () => {
    cancellation.abort();
  };
  process.once("SIGINT", cancel);
  process.once("SIGTERM", cancel);
  try {
    const result = await selected.run({
      ...request,
      signal: cancellation.signal,
      timeoutMs: request.timeoutMs ?? 120_000,
      maxCaptureBytesTotal: 2 * 1024 * 1024,
      strictUtf8: true,
    });
    if (result.exitCode === null || !acceptedCodes.includes(result.exitCode)) {
      const name = request.command === "git" ? "Git" : request.command;
      throw new Error(
        `${name} command failed (${String(result.exitCode)}): ${result.stderr}\n${result.stdout}`,
      );
    }
    return result;
  } finally {
    process.removeListener("SIGINT", cancel);
    process.removeListener("SIGTERM", cancel);
  }
}

/** Finite qualification commands share cancellation and bounded native execution. */
export async function runNative(
  executable: string,
  args: readonly string[],
  cwd = repositoryRoot,
  acceptedCodes: readonly number[] = [0],
  options: CommandOptions = {},
) {
  return executeNative(executor, { command: executable, args, cwd, ...options }, acceptedCodes);
}

/** Git inventory is NUL-delimited data, separate from bounded command diagnostics. */
async function* collectGitRecords(
  stream: AsyncIterable<Uint8Array>,
  records: string[],
): AsyncGenerator<Uint8Array> {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let pending = "";
  for await (const chunk of stream) {
    const parts = (pending + decoder.decode(chunk, { stream: true })).split("\0");
    pending = parts.pop() ?? "";
    for (const record of parts) {
      if (record !== "") {
        records.push(record);
      }
    }
    yield new Uint8Array(0);
  }
  pending += decoder.decode();
  assert.equal(pending, "", "Git inventory must end at a complete NUL-delimited record.");
}

export async function readGitInventory(kind: "tracked" | "untracked", cwd = repositoryRoot) {
  const records: string[] = [];
  const inventoryExecutor = createProcessExecutor({
    launch: async (request) => {
      const running = await adapter.launch(request);
      // Preserve the native child, exit, cleanup and capture-close owners.
      return { ...running, stdout: collectGitRecords(running.stdout, records) };
    },
  });
  const args = [
    "ls-files",
    "-z",
    ...(kind === "tracked" ? ["--stage"] : ["--others", "--exclude-standard"]),
  ];
  await executeNative(inventoryExecutor, { command: "git", args, cwd }, [0]);
  return records;
}

export async function runNode(
  args: readonly string[],
  cwd = repositoryRoot,
  acceptedCodes: readonly number[] = [0],
  executable = process.execPath,
  options: CommandOptions = {},
) {
  assert.ok(isAbsolute(executable), "The selected Node executable must be absolute.");
  return runNative(executable, args, cwd, acceptedCodes, options);
}

export async function runGit(args: readonly string[], cwd = repositoryRoot) {
  return runNative("git", args, cwd);
}

export async function runPnpm(
  args: readonly string[],
  cwd = repositoryRoot,
  acceptedCodes: readonly number[] = [0],
  options: CommandOptions = {},
) {
  const executable = process.env.npm_execpath;
  if (executable === undefined || !executable.includes("pnpm")) {
    throw new Error("Run this qualification through the pinned pnpm package script.");
  }
  return runNode([executable, ...args], cwd, acceptedCodes, process.execPath, options);
}

// Resolving a new graph and checking a cold consumer can outlast a short tool command.
export const consumerQualificationTimeoutMs = 300_000;

/** Resolve a fresh consumer online, then verify its exact native lock offline. */
export async function qualifyConsumerInstall(cwd: string): Promise<void> {
  const install = [
    "install",
    "--ignore-scripts",
    "--strict-peer-dependencies",
    "--config.engine-strict=true",
  ];
  const limits = { timeoutMs: consumerQualificationTimeoutMs };
  await runPnpm([...install, "--lockfile-only"], cwd, [0], limits);
  const lock = await readFile(join(cwd, "pnpm-lock.yaml"));
  await runPnpm([...install, "--frozen-lockfile"], cwd, [0], limits);
  await runPnpm([...install, "--frozen-lockfile", "--offline"], cwd, [0], limits);
  assert.deepEqual(await readFile(join(cwd, "pnpm-lock.yaml")), lock);
}
