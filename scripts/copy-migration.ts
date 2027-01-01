import assert from "node:assert/strict";
import {
  applyKnownFileTransaction,
  compileKnownFileTransactionPlan,
} from "@agent-teams/repository-mutation";
import type {
  KnownFileTransactionOperationInput,
  KnownFileTransactionPlanV1,
  KnownFileTransactionReceiptV1,
} from "@agent-teams/repository-mutation";
import { readStableCopyFile } from "./copy-receipt.ts";

/** The managed guidance passage in the starter before the modular frontend. */
export const predecessorGuidance = `The stack and the scope of this template are decided in
[ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md). Module composition,
live updates and plugins are not part of it: do not add them back, use the backend
template as their example. The same decision records the restart fallback to the
[live-update-first rule](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#live-update-first-start-here).`;

/** The same owned passage in the modular frontend starter. */
export const modularGuidance = `The UI stack is recorded in [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md).
The owner has directed the modular frontend described in [the implementation plan](IMPLEMENTATION_PLAN.md#required-modular-frontend).
[ADR-0004](docs/decisions/0004-modular-frontend-foundation.md) records the accepted successor.
Qualify Get Modular, live replacement and extension admission on each supported host.`;

export interface CopyMigrationUpdate {
  readonly path: string;
  readonly sourcePassage: string;
  readonly targetPassage: string;
}

export interface CopyMigration {
  readonly id: string;
  /** The starter revision whose managed passage the record was derived from. */
  readonly sourceRevision: string;
  /** The starter state the record moves a copy towards. */
  readonly target: string;
  readonly updates: readonly CopyMigrationUpdate[];
}

const modularFrontendGuidance: CopyMigrationUpdate = {
  path: "AGENTS.md",
  sourcePassage: predecessorGuidance,
  targetPassage: modularGuidance,
};

/** The recorded upgrades of copied files, oldest first. */
export const copyMigrations: readonly CopyMigration[] = [
  {
    id: "0001-modular-frontend-guidance",
    sourceRevision: "37a137771214c6ca29c47f36c2b0b3226eee80ae",
    target: "modular-frontend-foundation",
    updates: [modularFrontendGuidance],
  },
];

export type CopyMigrationDirection = "upgrade" | "revert";
export type CopyMigrationConflictReason = "missing-file" | "unrecognized-content";

export interface CopyMigrationConflict {
  readonly path: string;
  readonly reason: CopyMigrationConflictReason;
}

export interface CopyMigrationSummary {
  readonly migration: string;
  readonly direction: CopyMigrationDirection;
  readonly status: "ready" | "satisfied" | "conflict";
  readonly paths: readonly string[];
  readonly conflicts: readonly CopyMigrationConflict[];
  readonly planDigest?: string;
}

export type CopyMigrationApplication =
  | { readonly summary: CopyMigrationSummary; readonly outcome: "conflict" }
  | { readonly summary: CopyMigrationSummary; readonly outcome: "already-satisfied" }
  | {
      readonly summary: CopyMigrationSummary;
      readonly outcome: "applied";
      readonly receipt: KnownFileTransactionReceiptV1;
    };

interface ResolvedCopyMigration {
  readonly summary: CopyMigrationSummary;
  readonly plan?: KnownFileTransactionPlanV1;
}

function countOccurrences(text: string, needle: string): number {
  assert.ok(needle.length > 0, "A recorded passage must not be empty.");
  let count = 0;
  let from = 0;
  for (;;) {
    const at = text.indexOf(needle, from);
    if (at < 0) {
      return count;
    }
    count += 1;
    from = at + needle.length;
  }
}

function decode(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

async function resolveCopyMigration(
  root: string,
  migration: CopyMigration,
  direction: CopyMigrationDirection,
): Promise<ResolvedCopyMigration> {
  const operations: KnownFileTransactionOperationInput[] = [];
  const conflicts: CopyMigrationConflict[] = [];
  const paths: string[] = [];
  for (const update of migration.updates) {
    paths.push(update.path);
    const expected = direction === "upgrade" ? update.sourcePassage : update.targetPassage;
    const replacement = direction === "upgrade" ? update.targetPassage : update.sourcePassage;
    const file = await readStableCopyFile(root, update.path);
    if (file === undefined) {
      conflicts.push({ path: update.path, reason: "missing-file" });
      continue;
    }
    const text = decode(file.bytes);
    if (text === undefined) {
      conflicts.push({ path: update.path, reason: "unrecognized-content" });
      continue;
    }
    if (countOccurrences(text, expected) === 0 && countOccurrences(text, replacement) === 1) {
      continue;
    }
    if (countOccurrences(text, expected) !== 1 || countOccurrences(text, replacement) !== 0) {
      conflicts.push({ path: update.path, reason: "unrecognized-content" });
      continue;
    }
    const at = text.indexOf(expected);
    const next = `${text.slice(0, at)}${replacement}${text.slice(at + expected.length)}`;
    operations.push({
      path: update.path,
      precondition: {
        state: "known-file",
        acceptedPreimages: [{ bytes: file.bytes, mode: file.mode }],
      },
      postimage: { bytes: new TextEncoder().encode(next), mode: file.mode },
    });
  }
  const base = { migration: migration.id, direction, paths, conflicts };
  if (conflicts.length > 0) {
    return { summary: { ...base, status: "conflict" } };
  }
  if (operations.length === 0) {
    return { summary: { ...base, status: "satisfied" } };
  }
  const plan = compileKnownFileTransactionPlan({ operations });
  return {
    summary: { ...base, status: "ready", planDigest: plan.planDigest },
    plan,
  };
}

/** Read-only: reports whether a copy needs the recorded upgrade and which paths conflict. */
export async function previewCopyMigration(
  root: string,
  direction: CopyMigrationDirection = "upgrade",
): Promise<CopyMigrationSummary> {
  const migration = copyMigrations[0];
  assert.ok(migration !== undefined, "No copy migration is recorded.");
  return (await resolveCopyMigration(root, migration, direction)).summary;
}

/** Applies the plan the shared kernel compiled, so an edited target is refused. */
export async function applyCopyMigration(
  root: string,
  direction: CopyMigrationDirection = "upgrade",
): Promise<CopyMigrationApplication> {
  const migration = copyMigrations[0];
  assert.ok(migration !== undefined, "No copy migration is recorded.");
  const resolved = await resolveCopyMigration(root, migration, direction);
  if (resolved.plan === undefined) {
    return {
      summary: resolved.summary,
      outcome: resolved.summary.status === "conflict" ? "conflict" : "already-satisfied",
    };
  }
  const receipt = await applyKnownFileTransaction({ consumerRoot: root, plan: resolved.plan });
  return { summary: resolved.summary, outcome: "applied", receipt };
}
