import type { DocumentApi, ConfirmedDocumentViews } from "@starter/document-contracts";
import type { DocumentUpdatePort } from "../src/components/DocumentUpdateControls/documentUpdatePort.ts";

/** One session contract for static and explicitly enabled browser compositions. */
export interface DocumentRuntimeSession {
  readonly document: DocumentApi;
  readonly views: ConfirmedDocumentViews;
  readonly close: () => Promise<void>;
  readonly retryCleanup: () => Promise<void>;
  readonly updates?: DocumentUpdatePort;
}
