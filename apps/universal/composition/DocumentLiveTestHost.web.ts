import { createLiveTestCustody, type LiveTestCleanup } from "./DocumentLiveTestCustody.ts";
import type { BrowserAuthorityRefusalCode } from "live-module-updates/browser";

type StartFailureReason = BrowserAuthorityRefusalCode | "authority-disabled" | "start-failed";

/** Failure retains the exact cleanup evidence and a retry for the owned TEST Host. */
export class DocumentLiveTestStartError extends Error {
  readonly reason: StartFailureReason;
  readonly cleanup: LiveTestCleanup;
  readonly retryCleanup: () => Promise<LiveTestCleanup>;
  constructor(
    reason: StartFailureReason,
    cause: unknown,
    cleanup: LiveTestCleanup,
    retryCleanup: () => Promise<LiveTestCleanup>,
  ) {
    super("The TEST live document Host could not start.", { cause });
    this.name = "DocumentLiveTestStartError";
    this.reason = reason;
    this.cleanup = cleanup;
    this.retryCleanup = retryCleanup;
  }
}

class DisabledTestAuthorityError extends Error {}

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

/** Separate build-selected TEST only; the off result causes no browser acquisition. */
export async function createDocumentLiveTestHost(options: DocumentLiveTestOptions) {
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
  const [browserApi, { createMemoryDocumentStore }, live, contracts] = await Promise.all([
    import("live-module-updates/browser"),
    import("@starter/document/memory"),
    import("@starter/document-gm/live"),
    import("@starter/document-gm-contracts"),
  ]);
  const store = createMemoryDocumentStore();
  let authority: Awaited<ReturnType<typeof browserApi.openBrowserAuthorityStore>>;
  try {
    authority = await browserApi.openBrowserAuthorityStore({
      databaseName: `frontend-test-${testId}`,
      persistence: "best-effort",
    });
  } catch (error) {
    if (error instanceof browserApi.BrowserAuthorityRefused) {
      return { status: "refused", reason: error.code } as const;
    }
    throw error;
  }
  const custody = createLiveTestCustody(authority);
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
    const browser =
      bootstrap === "create"
        ? await authority.create(domain)
        : await authority.openExisting(domain);
    custody.setBrowser(browser);
    const attachment = await browser.attach({
      preparation: live.createDocumentPreparation(store, (candidate) => {
        if (candidate.closureId !== initial.closureId) {
          throw new Error("The TEST closure was not admitted by this build.");
        }
        return live.documentEntry;
      }),
      compatibility: {
        check: ({ candidate }) =>
          candidate.closureId === initial.closureId &&
          candidate.contract.id === initial.contract.id &&
          candidate.contract.revision === initial.contract.revision
            ? { status: "compatible" }
            : { status: "refused", reason: "test-build-incompatible" },
      },
      limits: { maxAttempts: 4, maxCandidates: 1, maxRetainedPredecessors: 1, maxActiveWork: 4 },
    });
    if (attachment.status !== "attached") {
      throw new DisabledTestAuthorityError("The retained TEST authority has disabled updates.");
    }
    const session = await live.createLiveDocumentSession(attachment.runtime);
    custody.setLive(session);
    return {
      status: "ready",
      mode: "test-web",
      document: session.document,
      views: session.views,
      close: custody.close,
      retryCleanup: custody.retryCleanup,
      originalCleanup: custody.original,
    } as const;
  } catch (error) {
    if (error instanceof live.LiveDocumentSessionStartError) {
      custody.setLive({ close: async () => error.cleanup, retryCleanup: error.retryCleanup });
    }
    const cleanup = await custody.close();
    const reason =
      error instanceof browserApi.BrowserAuthorityRefused
        ? error.code
        : error instanceof DisabledTestAuthorityError
          ? "authority-disabled"
          : "start-failed";
    throw new DocumentLiveTestStartError(reason, error, cleanup, custody.retryCleanup);
  }
}
