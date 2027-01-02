import type { DocumentStore } from "@starter/document-contracts";
import { createDocumentLifetime } from "./document-lifetime.js";
import { createDocumentCompositionWithLifetime } from "./create-document-internal.js";

export { DocumentSessionClosedError } from "./document-lifetime.js";
export { DocumentCompositionStartError } from "./create-document-internal.js";

/** The application owns the store and closes the composition when its session ends. */
export async function createDocumentComposition(store: DocumentStore) {
  return await createDocumentCompositionWithLifetime(store, createDocumentLifetime);
}
