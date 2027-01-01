import { productIdentity } from "../src/productIdentity";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { documentIdentity, DocumentCapability } from "@starter/document-gm-contracts";
import { createDocumentPreparation, documentEntry } from "@starter/document-gm/live";
import { DocumentSessionCleanupError } from "./DocumentSessionOwner.ts";
import {
  DocumentBrowserHostStartError,
  openExperimentalDocumentBrowserHost,
} from "./DocumentBrowserHost.web.ts";
import { createDocumentUpdatePort } from "./DocumentUpdatePortAdapter.ts";
import { createDocumentBrowserUpdates } from "./DocumentBrowserUpdates.ts";
import { createDocumentProductPolicy } from "./DocumentProductPolicy.ts";
import type { DocumentBrowserHostCleanup } from "./DocumentBrowserHostCustody.ts";

/** A product build owns these identifiers; changing them requires an explicit migration. */
const policy = createDocumentProductPolicy(
  productIdentity.id,
  productIdentity.channel,
  { id: DocumentCapability.id, revision: String(DocumentCapability.revision) },
  documentIdentity.journalId,
);
const { initial, admitted } = policy;

export class DocumentBrowserRefusal extends Error {
  readonly code: string;
  constructor(code: string, cause?: unknown) {
    super("The local Document authority could not be opened.", { cause });
    this.code = code;
  }
}
async function requireRelease(
  result: DocumentBrowserHostCleanup,
  retry: () => Promise<DocumentBrowserHostCleanup>,
): Promise<void> {
  if (!result.complete) {
    throw new DocumentSessionCleanupError(result, async () => {
      await requireRelease(await retry(), retry);
    });
  }
}

/** Only a build-selected web entry calls this with an explicit create/open decision. */
export async function createProductBrowserDocument(bootstrap: "create" | "open") {
  if (typeof window === "undefined") {
    throw new DocumentBrowserRefusal("unsupported-origin");
  }
  const { protocol, hostname } = window.location;
  if (
    protocol !== "https:" &&
    !(protocol === "http:" && (hostname === "localhost" || hostname === "127.0.0.1"))
  ) {
    throw new DocumentBrowserRefusal("unsupported-origin");
  }
  const store = createMemoryDocumentStore();
  const preparation = createDocumentPreparation(store, async (candidate) => {
    if (!admitted(candidate)) {
      throw new DocumentBrowserRefusal("candidate-not-approved");
    }
    if (candidate.closureId === initial.closureId) {
      return documentEntry;
    }
    const { documentV2Entry } = await import("./DocumentProductEntryV2.ts");
    return documentV2Entry;
  });
  try {
    const opened = await openExperimentalDocumentBrowserHost({
      authority: { databaseName: policy.databaseName, persistence: "required" },
      bootstrap,
      domain: {
        domainId: policy.domainId,
        incarnation: policy.incarnation,
        initial,
        history: { retention: "recent", maxAttempts: 8, maxBytes: 1024 * 1024 },
      },
      admitInitial: policy.admitInitial,
      admitRetained: admitted,
      // The experimental memory store's read is effect-free and can verify the
      // selected generation without mutating the document or confirmed state.
      verifyAdoptionByRead: true,
      attachment: {
        preparation,
        compatibility: {
          check: ({ candidate }) =>
            admitted(candidate)
              ? { status: "compatible" }
              : { status: "refused", reason: "product-build-incompatible" },
        },
        limits: { maxAttempts: 4, maxCandidates: 1, maxRetainedPredecessors: 1, maxActiveWork: 4 },
      },
    });
    if (opened.status === "refused") {
      throw new DocumentBrowserRefusal(opened.reason);
    }
    const { session, custody, browser, runtime } = opened;
    let closing = false;
    const updates = createDocumentBrowserUpdates(
      browser,
      runtime,
      initial.contract,
      () => closing,
      (candidate) =>
        candidate === "rollback"
          ? initial.closureId
          : candidate === "update"
            ? policy.updateClosure
            : undefined,
    );
    return {
      document: session.document,
      views: session.views,
      updates: createDocumentUpdatePort(updates),
      close: async () => {
        closing = true;
        await requireRelease(await custody.close(), custody.retryCleanup);
      },
      retryCleanup: async () => {
        await requireRelease(await custody.retryCleanup(), custody.retryCleanup);
      },
    };
  } catch (error) {
    if (error instanceof DocumentBrowserHostStartError) {
      if (!error.cleanup.complete) {
        throw new DocumentSessionCleanupError(error, async () => {
          await requireRelease(await error.retryCleanup(), error.retryCleanup);
        });
      }
      throw new DocumentBrowserRefusal(error.reason, error);
    }
    throw error;
  }
}
