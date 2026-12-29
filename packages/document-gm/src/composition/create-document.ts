import { assemblyFor } from "@get-modular/assembly";
import type { DocumentApi, DocumentStore } from "@starter/document-contracts";
import { StoreCapability, type DocumentCapabilities } from "@starter/document-gm-contracts";
import { prepareDocument } from "./document.root.js";
import { createDocumentLifetime } from "./document-lifetime.js";

export { DocumentSessionClosedError } from "./document-lifetime.js";

/** The application owns the store and closes the composition when its session ends. */
export async function createDocumentComposition(store: DocumentStore) {
  const preparation = await prepareDocument(assemblyFor<DocumentCapabilities>());
  if (preparation.status !== "prepared") {
    throw new Error("Document composition was refused.", { cause: preparation });
  }
  const lifetime = createDocumentLifetime();
  try {
    const result = await preparation.prepared.run({
      scope: lifetime.resources,
      inputs: { store: { [StoreCapability.id]: store } },
    });
    if (result.status !== "succeeded") {
      throw new Error("Document activation failed.", { cause: result });
    }
    lifetime.registerDrain();
    const selected = result.roots.document;
    const document: DocumentApi = {
      read: () => lifetime.invoke(() => selected.read()),
      rename: (command) => lifetime.invoke(() => selected.rename(command)),
    };
    return { document, close: lifetime.close };
  } catch (error) {
    try {
      await lifetime.close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "Document activation and cleanup failed.", {
        cause: cleanupError,
      });
    }
    throw error;
  }
}
