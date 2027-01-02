import type { DocumentBrowserHostCleanup } from "./DocumentBrowserHostCustody.ts";
import {
  DocumentBrowserHostStartError,
  openExperimentalDocumentBrowserHost,
} from "./DocumentBrowserHost.web.ts";
import { createDocumentLiveTestStore } from "./DocumentLiveTestStore.ts";
import { createDocumentLiveTestUpdates } from "./DocumentLiveTestUpdates.ts";
import { createDocumentLiveTestTrace } from "./DocumentLiveTestTrace.ts";
import type { BrowserAuthorityRefusalCode } from "live-module-updates/browser";

type StartFailureReason = BrowserAuthorityRefusalCode | "authority-disabled" | "start-failed";

/** Failure retains the exact cleanup evidence and a retry for the owned TEST Host. */
export class DocumentLiveTestStartError extends Error {
  readonly reason: StartFailureReason;
  readonly cleanup: DocumentBrowserHostCleanup;
  readonly retryCleanup: () => Promise<DocumentBrowserHostCleanup>;
  constructor(
    reason: StartFailureReason,
    cause: unknown,
    cleanup: DocumentBrowserHostCleanup,
    retryCleanup: () => Promise<DocumentBrowserHostCleanup>,
  ) {
    super("The TEST live document Host could not start.", { cause });
    this.name = "DocumentLiveTestStartError";
    this.reason = reason;
    this.cleanup = cleanup;
    this.retryCleanup = retryCleanup;
  }
}

export interface DocumentLiveTestOptions {
  /** A synthetic test identity, stable across create and reopen. */
  readonly testId: string;
  /** Reopen is explicit; never recreate after a failed reopen. */
  readonly bootstrap: "create" | "open";
}

function bootstrapChoice(value: unknown): "create" | "open" {
  if (value !== "create" && value !== "open") {
    throw new TypeError("The TEST bootstrap decision must be explicit.");
  }
  return value;
}

function testIdentity(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9-]{0,47}$/u.test(value)) {
    throw new TypeError("A bounded synthetic TEST identity is required.");
  }
  return value;
}

function testProfile(value: unknown): boolean {
  return value === "cooperative-operation-v1";
}

/** Separate build-selected TEST only; the off result causes no browser acquisition. */
export function createDocumentLiveTestHost(options: DocumentLiveTestOptions) {
  return createTestHost(options, false, () => {});
}

/** TEST-only refusal probe; never passed to the experimental production policy API. */
export function createDocumentLiveTestHostRejectingRetainedB(
  options: DocumentLiveTestOptions,
  onEntry: (stage: "prepare" | "load" | "admit-b") => void,
) {
  return createTestHost(options, true, onEntry);
}

async function createTestHost(
  options: DocumentLiveTestOptions,
  rejectRetainedB: boolean,
  onEntry: (stage: "prepare" | "load" | "admit-b") => void,
) {
  if (process.env.EXPO_PUBLIC_DOCUMENT_TEST_LIVE !== "1") {
    return { status: "disabled", reason: "build-policy" } as const;
  }
  if (typeof window === "undefined") {
    return { status: "disabled", reason: "no-window" } as const;
  }
  const { protocol, hostname } = window.location;
  if (
    protocol !== "https:" &&
    !(protocol === "http:" && (hostname === "localhost" || hostname === "127.0.0.1"))
  ) {
    return { status: "disabled", reason: "unsupported-origin" } as const;
  }
  const testId = testIdentity(options.testId);
  const bootstrap = bootstrapChoice(options.bootstrap);
  const [{ createMemoryDocumentStore }, live, contracts] = await Promise.all([
    import("@starter/document/memory"),
    import("@starter/document-gm/live"),
    import("@starter/document-gm-contracts"),
  ]);
  const controlled = createDocumentLiveTestStore(createMemoryDocumentStore());
  const loads = { a: 0, b: 0 };
  try {
    const initial = {
      generationId: "test-document-a",
      closureId: "test/document/a",
      contract: {
        id: contracts.DocumentCapability.id,
        revision: String(contracts.DocumentCapability.revision),
      },
      profile: "cooperative-operation-v1" as const,
    };
    const domain = {
      domainId: `test/frontend/${testId}`,
      incarnation: `test-installation/${testId}`,
      initial,
      history: { retention: "recent" as const, maxAttempts: 8, maxBytes: 1024 * 1024 },
    };
    const preparation = live.createDocumentPreparation(controlled.store, async (candidate) => {
      onEntry("load");
      if (candidate.closureId === "test/document/a") {
        loads.a++;
        return live.documentEntry;
      }
      if (candidate.closureId === "test/document/b") {
        const { createDocumentTestEntryB } = await import("./DocumentLiveTestEntryB.ts");
        loads.b++;
        return createDocumentTestEntryB(() => {
          trace.finalizedB();
        });
      }
      throw new Error("The TEST closure was not admitted by this build.");
    });
    const trace = createDocumentLiveTestTrace(preparation);
    const opened = await openExperimentalDocumentBrowserHost({
      authority: { databaseName: `frontend-test-${testId}`, persistence: "best-effort" },
      domain,
      bootstrap,
      admitInitial: (candidate) =>
        candidate.generationId === initial.generationId &&
        candidate.closureId === initial.closureId &&
        testProfile(candidate.profile) &&
        candidate.contract.id === initial.contract.id &&
        candidate.contract.revision === initial.contract.revision,
      admitRetained: (candidate) => {
        if (candidate.closureId === "test/document/b") {
          onEntry("admit-b");
        }
        return (
          (candidate.closureId === "test/document/a"
            ? candidate.generationId === initial.generationId
            : !rejectRetainedB &&
              candidate.closureId === "test/document/b" &&
              /^generation\/[a-zA-Z0-9/_-]+$/u.test(candidate.generationId)) &&
          testProfile(candidate.profile) &&
          candidate.contract.id === initial.contract.id &&
          candidate.contract.revision === initial.contract.revision
        );
      },
      attachment: {
        preparation: {
          open(context) {
            onEntry("prepare");
            return trace.preparation.open(context);
          },
        },
        compatibility: {
          check: ({ candidate }) =>
            (candidate.closureId === "test/document/a" ||
              candidate.closureId === "test/document/b") &&
            candidate.contract.id === initial.contract.id &&
            candidate.contract.revision === initial.contract.revision
              ? { status: "compatible" }
              : { status: "refused", reason: "test-build-incompatible" },
        },
        limits: { maxAttempts: 4, maxCandidates: 1, maxRetainedPredecessors: 1, maxActiveWork: 4 },
      },
    });
    if (opened.status === "refused") {
      return opened;
    }
    return await wrapTestHost(opened, controlled, trace, initial.contract, loads);
  } catch (error) {
    if (error instanceof DocumentBrowserHostStartError) {
      throw new DocumentLiveTestStartError(
        error.reason,
        error.cause,
        error.cleanup,
        error.retryCleanup,
      );
    }
    throw error;
  }
}

async function wrapTestHost(
  opened: Extract<
    Awaited<ReturnType<typeof openExperimentalDocumentBrowserHost>>,
    { status: "ready" }
  >,
  controlled: ReturnType<typeof createDocumentLiveTestStore>,
  trace: ReturnType<typeof createDocumentLiveTestTrace>,
  contract: { readonly id: string; readonly revision: string },
  loads: { readonly a: number; readonly b: number },
) {
  const { browser, runtime, session, custody } = opened;
  try {
    let closing = false;
    const updates = createDocumentLiveTestUpdates(browser, runtime, contract, () => closing);
    return {
      status: "ready",
      mode: "test-web",
      document: session.document,
      views: session.views,
      holdNextRead() {
        if (closing) {
          throw new Error("The TEST Host is closing.");
        }
        return controlled.holdNextRead();
      },
      startUpdate: updates.start,
      lastUpdate: updates.last,
      original: updates.original,
      inspect() {
        return Object.freeze({
          closureId: browser.inspect().candidate.closureId,
          loadsA: loads.a,
          loadsB: loads.b,
        });
      },
      trace: () => trace.snapshot(),
      close() {
        closing = true;
        return custody.close();
      },
      retryCleanup: custody.retryCleanup,
      originalCleanup: custody.original,
    } as const;
  } catch (error) {
    const cleanup = await custody.close();
    throw new DocumentLiveTestStartError("start-failed", error, cleanup, custody.retryCleanup);
  }
}
