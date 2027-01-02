import type { DocumentRuntimeSession } from "./DocumentRuntimeSession";
import { createProductBrowserDocument } from "./DocumentProductBrowser.web.ts";

export function createDocumentApi(bootstrap?: "create" | "open"): Promise<DocumentRuntimeSession> {
  if (bootstrap === undefined) {
    throw new TypeError("An explicit Document authority choice is required.");
  }
  return createProductBrowserDocument(bootstrap);
}
