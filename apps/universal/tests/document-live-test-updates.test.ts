import assert from "node:assert/strict";
import { test } from "node:test";
import type { BrowserHostSession } from "live-module-updates/browser";
import type { UpdateRuntime } from "live-module-updates";
import type { DocumentOperation, DocumentOperationResult } from "@starter/document-gm/live";
import { createDocumentLiveTestUpdates } from "../composition/DocumentLiveTestUpdates.ts";

const candidate = {
  generationId: "test-a",
  closureId: "test/document/a",
  contract: { id: "starter/document", revision: "1" },
  profile: "cooperative-operation-v1",
} as const;
const snapshot = {
  domainId: "test",
  incarnation: "test",
  ownerEpoch: "1",
  revision: "0",
  candidate,
  head: { generationId: "test-a", revision: "0" },
  basis: "0",
  enabled: true,
  serving: true,
  sealed: false,
  pendingCalls: 0,
  uncertainMutations: 0,
  history: { attempts: 0, reservedBytes: 0, maxAttempts: 8, maxBytes: 8192 },
};

void test("unapproved C is refused before reading authority or starting an intent", () => {
  let reads = 0;
  let starts = 0;
  const browser: Pick<BrowserHostSession, "inspect" | "createIntent" | "original"> = {
    inspect: () => {
      reads++;
      return snapshot;
    },
    createIntent: (description) => {
      reads++;
      return { attemptId: "test-id", candidate: { ...description, generationId: "test-b" } };
    },
    original: async () => ({ status: "unknown" }),
  };
  const runtime: Pick<
    UpdateRuntime<readonly [DocumentOperation], DocumentOperationResult>,
    "startUpdate"
  > = {
    startUpdate: () => {
      starts++;
      return { status: "refused", reason: "closed" };
    },
  };
  const updates = createDocumentLiveTestUpdates(browser, runtime, candidate.contract, () => false);
  assert.deepEqual(updates.start("c"), { status: "refused", reason: "candidate-not-approved" });
  assert.equal(reads, 0);
  assert.equal(starts, 0);
});

void test("a thrown start retains the exact unknown attempt and prevents a replacement intent", async () => {
  let starts = 0;
  let intents = 0;
  const observed: string[] = [];
  const browser: Pick<BrowserHostSession, "inspect" | "createIntent" | "original"> = {
    inspect: () => snapshot,
    createIntent: (description) => {
      intents++;
      return {
        attemptId: "original-attempt",
        candidate: { ...description, generationId: "test-b" },
      };
    },
    original: async (attemptId) => {
      observed.push(attemptId);
      return { status: "unknown" };
    },
  };
  const runtime: Pick<
    UpdateRuntime<readonly [DocumentOperation], DocumentOperationResult>,
    "startUpdate"
  > = {
    startUpdate: () => {
      starts++;
      throw new Error("TEST start observation failed");
    },
  };
  const updates = createDocumentLiveTestUpdates(browser, runtime, candidate.contract, () => false);
  assert.deepEqual(updates.start("b"), { status: "unknown", attemptId: "original-attempt" });
  assert.deepEqual(updates.start("b"), { status: "refused", reason: "original-in-progress" });
  assert.deepEqual(await updates.original("original-attempt"), { status: "unknown" });
  assert.deepEqual(observed, ["original-attempt"]);
  assert.equal(intents, 1);
  assert.equal(starts, 1);
});
