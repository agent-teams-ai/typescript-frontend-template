import type { BrowserHostSession } from "live-module-updates/browser";
import type { StartUpdateResult, UpdateHandle, UpdateRuntime } from "live-module-updates";
import type { DocumentOperation, DocumentOperationResult } from "@starter/document-gm/live";

export type DocumentUpdateRefusal =
  | "candidate-not-approved"
  | "original-in-progress"
  | "already-active"
  | "host-closed"
  | "authority-unavailable";
export type DocumentUpdateResult =
  | StartUpdateResult
  | { readonly status: "refused"; readonly reason: DocumentUpdateRefusal }
  | { readonly status: "unknown"; readonly attemptId: string };

/** Creates at most one unresolved intent and retains its original handle. */
export function createDocumentBrowserUpdates(
  browser: Pick<BrowserHostSession, "inspect" | "createIntent" | "original">,
  runtime: Pick<
    UpdateRuntime<readonly [DocumentOperation], DocumentOperationResult>,
    "startUpdate"
  >,
  contract: { readonly id: string; readonly revision: string },
  isClosing: () => boolean,
  selectClosure: (candidate: unknown) => string | undefined,
) {
  let last: UpdateHandle | undefined;
  let uncertainAttempt: string | undefined;
  function start(candidate: unknown): DocumentUpdateResult {
    if (isClosing()) {
      return { status: "refused", reason: "host-closed" };
    }
    const closureId = selectClosure(candidate);
    if (closureId === undefined) {
      return { status: "refused", reason: "candidate-not-approved" };
    }
    if (uncertainAttempt !== undefined) {
      return { status: "refused", reason: "original-in-progress" };
    }
    if (last !== undefined) {
      const prior = last.inspect();
      if (!prior.settled || prior.publication.status === "unknown") {
        return { status: "refused", reason: "original-in-progress" };
      }
    }
    let intent: ReturnType<BrowserHostSession["createIntent"]>;
    try {
      if (browser.inspect().candidate.closureId === closureId) {
        return { status: "refused", reason: "already-active" };
      }
      intent = browser.createIntent({
        closureId,
        contract,
        profile: "cooperative-operation-v1",
      });
    } catch {
      // Selecting an intent is read-only and has not sent an update.
      return { status: "refused", reason: "authority-unavailable" };
    }
    try {
      const result = runtime.startUpdate(intent);
      if (result.status !== "refused") {
        last = result.handle;
      }
      return result;
    } catch {
      // A thrown start can have entered the runtime: preserve the exact identity
      // and do not authorize a new intent from an uncertain outcome.
      uncertainAttempt = intent.attemptId;
      return { status: "unknown", attemptId: intent.attemptId };
    }
  }
  return {
    current: () => browser.inspect().candidate.closureId,
    attemptId: () => uncertainAttempt ?? last?.attemptId,
    start,
    last: () => (uncertainAttempt === undefined ? last : undefined),
    original: (attemptId: string) => browser.original(attemptId),
  };
}
