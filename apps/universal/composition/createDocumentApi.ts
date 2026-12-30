import { createMemoryDocumentStore } from "@starter/document/memory";
import { createDocumentComposition, DocumentCompositionStartError } from "@starter/document-gm";
import type { DocumentRuntimeSession } from "./DocumentRuntimeSession";
import { DocumentSessionCleanupError } from "./DocumentSessionOwner";

/** Each mounted application owns a store and its composition lifetime. */
export async function createDocumentApi(
  bootstrap?: "create" | "open",
): Promise<DocumentRuntimeSession> {
  void bootstrap;
  try {
    const composition = await createDocumentComposition(createMemoryDocumentStore());
    return { ...composition, retryCleanup: () => composition.close() };
  } catch (error) {
    if (error instanceof DocumentCompositionStartError) {
      throw new DocumentSessionCleanupError(error, () => error.retryCleanup());
    }
    throw error;
  }
}
