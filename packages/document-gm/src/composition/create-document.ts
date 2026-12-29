import { assemblyFor } from "@get-modular/assembly";
import { createScope } from "@get-modular/resources";
import type { DocumentStore } from "@starter/document-contracts";
import { StoreCapability, type DocumentCapabilities } from "@starter/document-gm-contracts";
import { prepareDocument } from "./document.root.js";

/** The application owns the store and closes the composition when its session ends. */
export async function createDocumentComposition(store: DocumentStore) {
  const preparation = await prepareDocument(assemblyFor<DocumentCapabilities>());
  if (preparation.status !== "prepared") {
    throw new Error("Document composition was refused.", { cause: preparation });
  }
  const lifetime = createScope({ name: "document-host" });
  const close = async () => {
    const report = await lifetime.control.close();
    if (!report.complete) {
      throw new Error("Document cleanup did not complete.", { cause: report });
    }
  };
  try {
    const result = await preparation.prepared.run({
      scope: lifetime.resources,
      inputs: { store: { [StoreCapability.id]: store } },
    });
    if (result.status !== "succeeded") {
      throw new Error("Document activation failed.", { cause: result });
    }
    return { document: result.roots.document, close };
  } catch (error) {
    try {
      await close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], "Document activation and cleanup failed.", {
        cause: cleanupError,
      });
    }
    throw error;
  }
}
