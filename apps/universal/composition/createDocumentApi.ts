import { createDocument } from "@starter/document";
import { createMemoryDocumentStore } from "@starter/document/memory";
import type { DocumentApi } from "@starter/document-contracts";

/** Application-owned adapter selection, instantiated once per mounted root. */
export function createDocumentApi(): DocumentApi {
  return createDocument(createMemoryDocumentStore());
}
