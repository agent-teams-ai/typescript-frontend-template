import type { BrowserHostSession } from "live-module-updates/browser";
import type { UpdateRuntime } from "live-module-updates";
import type { DocumentOperation, DocumentOperationResult } from "@starter/document-gm/live";
import { createDocumentBrowserUpdates } from "./DocumentBrowserUpdates.ts";
export type {
  DocumentUpdateRefusal as TestUpdateRefusal,
  DocumentUpdateResult as TestUpdateResult,
} from "./DocumentBrowserUpdates.ts";

/** The TEST policy exposes only its build-approved B entry. */
export function createDocumentLiveTestUpdates(
  browser: Pick<BrowserHostSession, "inspect" | "createIntent" | "original">,
  runtime: Pick<
    UpdateRuntime<readonly [DocumentOperation], DocumentOperationResult>,
    "startUpdate"
  >,
  contract: { readonly id: string; readonly revision: string },
  isClosing: () => boolean,
) {
  return createDocumentBrowserUpdates(browser, runtime, contract, isClosing, (candidate) =>
    candidate === "b" ? "test/document/b" : undefined,
  );
}
