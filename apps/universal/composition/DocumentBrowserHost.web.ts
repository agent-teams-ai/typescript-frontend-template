import type {
  BrowserAuthorityOptions,
  BrowserDomainOptions,
  BrowserHostAttachOptions,
  BrowserAuthorityRefusalCode,
} from "live-module-updates/browser";
import type { DocumentOperation, DocumentOperationResult } from "@starter/document-gm/live";
import {
  createDocumentBrowserHostCustody,
  type DocumentBrowserHostCleanup,
} from "./DocumentBrowserHostCustody.ts";

/** Experimental Document Host orchestration; no production admission policy is supplied here. */
type Attach = BrowserHostAttachOptions<readonly [DocumentOperation], DocumentOperationResult>;
export interface ExperimentalDocumentBrowserPolicy {
  readonly authority: BrowserAuthorityOptions;
  readonly domain: BrowserDomainOptions;
  readonly bootstrap: "create" | "open";
  /** Must check the whole initial descriptor against build-owned admission before acquisition. */
  readonly admitInitial: (initial: BrowserDomainOptions["initial"]) => boolean;
  /** Must admit the retained descriptor before any preparation or entry load. */
  readonly admitRetained: (candidate: BrowserDomainOptions["initial"]) => boolean;
  /** Opt in only when a read has been qualified as safe for this Host's store. */
  readonly verifyAdoptionByRead?: boolean;
  readonly attachment: Omit<Attach, "adoption">;
}
export class DocumentBrowserHostStartError extends Error {
  readonly reason: BrowserAuthorityRefusalCode | "authority-disabled" | "start-failed";
  readonly cleanup: DocumentBrowserHostCleanup;
  readonly retryCleanup: () => Promise<DocumentBrowserHostCleanup>;
  constructor(
    reason: BrowserAuthorityRefusalCode | "authority-disabled" | "start-failed",
    cause: unknown,
    cleanup: DocumentBrowserHostCleanup,
    retryCleanup: () => Promise<DocumentBrowserHostCleanup>,
  ) {
    super("Document browser Host startup failed.", { cause });
    this.reason = reason;
    this.cleanup = cleanup;
    this.retryCleanup = retryCleanup;
  }
}
class DisabledAuthorityError extends Error {}

function explicitlyAccepted(value: unknown): boolean {
  return value === true;
}

function bootstrapAllowed(value: unknown): value is "create" | "open" {
  return value === "create" || value === "open";
}

export class DocumentRetainedAdmissionError extends TypeError {
  readonly code: string = "document.retained-generation-not-admitted";
  constructor() {
    super("Retained Document generation was not admitted by the build policy.");
  }
}

/** TESTs and the Host use the same pre-preparation retained admission check. */
export function requireRetainedAdmission(
  candidate: BrowserDomainOptions["initial"],
  headGeneration: string,
  admit: ExperimentalDocumentBrowserPolicy["admitRetained"],
): void {
  const snapshot = structuredClone(candidate);
  Object.freeze(snapshot.contract);
  Object.freeze(snapshot);
  if (snapshot.generationId !== headGeneration || !explicitlyAccepted(admit(snapshot))) {
    throw new DocumentRetainedAdmissionError();
  }
}

/** Copy structural options synchronously; policy callback closures must themselves be immutable. */
export function snapshotDocumentAttachment(
  attachment: Omit<Attach, "adoption">,
): Omit<Attach, "adoption"> {
  const preparationOpen = attachment.preparation.open.bind(attachment.preparation);
  const compatibilityCheck = attachment.compatibility.check.bind(attachment.compatibility);
  return Object.freeze({
    preparation: Object.freeze({ open: preparationOpen }),
    compatibility: Object.freeze({ check: compatibilityCheck }),
    limits: Object.freeze(structuredClone(attachment.limits)),
  });
}

/** Identity, policy callbacks and adapters are supplied by a trusted build, not user input.
 * This checks initial admission before IndexedDB; LMU validates its identity options on acquisition.
 */
export async function openExperimentalDocumentBrowserHost(
  policy: ExperimentalDocumentBrowserPolicy,
) {
  const bootstrap = policy.bootstrap;
  const domain = structuredClone(policy.domain);
  const authorityOptions = structuredClone(policy.authority);
  const admitInitial = policy.admitInitial;
  const admitRetained = policy.admitRetained;
  const attachmentOptions = snapshotDocumentAttachment(policy.attachment);
  const verifyAdoption = policy.verifyAdoptionByRead === true;
  Object.freeze(domain.initial.contract);
  Object.freeze(domain.initial);
  Object.freeze(domain.history);
  Object.freeze(domain);
  if (!bootstrapAllowed(bootstrap) || !explicitlyAccepted(admitInitial(domain.initial))) {
    throw new TypeError("Initial Document generation must be admitted by the build policy.");
  }
  const [browserApi, live] = await Promise.all([
    import("live-module-updates/browser"),
    import("@starter/document-gm/live"),
  ]);
  let authority: Awaited<ReturnType<typeof browserApi.openBrowserAuthorityStore>>;
  try {
    authority = await browserApi.openBrowserAuthorityStore(authorityOptions);
  } catch (error) {
    if (error instanceof browserApi.BrowserAuthorityRefused) {
      return { status: "refused", reason: error.code } as const;
    }
    throw error;
  }
  const custody = createDocumentBrowserHostCustody(authority);
  try {
    const browser =
      bootstrap === "create"
        ? await authority.create(domain)
        : await authority.openExisting(domain);
    custody.setBrowser(browser);
    const retained = browser.inspect();
    requireRetainedAdmission(retained.candidate, retained.head.generationId, admitRetained);
    const attachment = await browser.attach({
      ...attachmentOptions,
      ...(verifyAdoption
        ? {
            adoption: {
              args: [{ kind: "read" }] as const,
              accept: (value: DocumentOperationResult) =>
                value.kind === "read" && value.result.status !== "unavailable",
            },
          }
        : {}),
    });
    if (attachment.status !== "attached") {
      throw new DisabledAuthorityError("The retained authority has disabled updates.");
    }
    const session = await live.createLiveDocumentSession(attachment.runtime);
    custody.setLive(session);
    return { status: "ready", browser, runtime: attachment.runtime, session, custody } as const;
  } catch (error) {
    if (error instanceof live.LiveDocumentSessionStartError) {
      custody.setLive({ close: async () => error.cleanup, retryCleanup: error.retryCleanup });
    }
    const cleanup = await custody.close();
    const reason =
      error instanceof browserApi.BrowserAuthorityRefused
        ? error.code
        : error instanceof DisabledAuthorityError
          ? "authority-disabled"
          : "start-failed";
    throw new DocumentBrowserHostStartError(reason, error, cleanup, custody.retryCleanup);
  }
}
