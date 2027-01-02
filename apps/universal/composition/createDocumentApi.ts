import { createMemoryDocumentStore } from "@starter/document/memory";
import { createDocumentComposition, DocumentCompositionStartError } from "@starter/document-gm";
import type { DocumentRuntimeSession } from "./DocumentRuntimeSession.ts";
import { DocumentSessionCleanupError } from "./DocumentSessionOwner.ts";
import type { DocumentUpdatePort } from "../src/components/DocumentUpdateControls/documentUpdatePort.ts";

/** The fixed composition exposes the same commands without loading a live Host. */
const disabledUpdates = Object.freeze<DocumentUpdatePort>({
  mode: "disabled",
  current: () => "static",
  start: () => ({ status: "refused", reason: "replacement-disabled" }),
  observe: async () => ({ status: "unavailable" }),
  reconcile: async () => ({ status: "unavailable" }),
  retryCleanup: async () => ({ status: "unavailable" }),
});

/** Each mounted application owns a store and its composition lifetime. */
export async function createDocumentApi(
  bootstrap?: "create" | "open",
): Promise<DocumentRuntimeSession> {
  void bootstrap;
  try {
    const composition = await createDocumentComposition(createMemoryDocumentStore());
    return { ...composition, updates: disabledUpdates, retryCleanup: () => composition.close() };
  } catch (error) {
    if (error instanceof DocumentCompositionStartError) {
      throw new DocumentSessionCleanupError(error, () => error.retryCleanup());
    }
    throw error;
  }
}
