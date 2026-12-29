import { createMemoryDocumentStore } from "@starter/document/memory";
import { createDocumentComposition } from "@starter/document-gm";

/** Each mounted application owns a store and its composition lifetime. */
export function createDocumentApi() {
  return createDocumentComposition(createMemoryDocumentStore());
}
