import type { DocumentRuntimeSession } from "./DocumentRuntimeSession";
import { createProductBrowserDocument } from "./DocumentProductBrowser.web.ts";

/** Selected only for an explicitly built desktop development profile. */
export function createDocumentApi(bootstrap?: "create" | "open"): Promise<DocumentRuntimeSession> {
  if (bootstrap === undefined) {
    throw new TypeError("An explicit Document authority choice is required.");
  }
  return createProductBrowserDocument(bootstrap, "desktop");
}
