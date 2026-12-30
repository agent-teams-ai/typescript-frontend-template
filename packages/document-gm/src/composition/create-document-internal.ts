import { assemblyFor } from "@get-modular/assembly";
import type { DocumentStore } from "@starter/document-contracts";
import {
  ConfirmedDocumentCapability,
  StoreCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";
import { prepareDocument } from "./document.root.js";
import { createDocumentLifetime } from "./document-lifetime.js";
import { createConfirmedSession } from "./confirmed-session.js";

/** An activation failure with unreleased Host resources retains the exact retry. */
export class DocumentCompositionStartError extends Error {
  readonly cleanupError: unknown;
  readonly retryCleanup: () => Promise<void>;
  constructor(cause: unknown, cleanupError: unknown, retryCleanup: () => Promise<void>) {
    super("Document activation failed with cleanup debt.", { cause });
    this.name = "DocumentCompositionStartError";
    this.cleanupError = cleanupError;
    this.retryCleanup = retryCleanup;
  }
}

/** Internal seam; production supplies its own Host lifetime. */
export async function createDocumentCompositionWithLifetime(
  store: DocumentStore,
  openLifetime: () => ReturnType<typeof createDocumentLifetime>,
) {
  const preparation = await prepareDocument(assemblyFor<DocumentCapabilities>());
  if (preparation.status !== "prepared") {
    throw new Error("Document composition was refused.", { cause: preparation });
  }
  const lifetime = openLifetime();
  try {
    const confirmed = createConfirmedSession(lifetime.resources);
    const result = await preparation.prepared.run({
      scope: lifetime.resources,
      inputs: {
        store: { [StoreCapability.id]: store },
        confirmed: { [ConfirmedDocumentCapability.id]: confirmed.readonly },
      },
    });
    if (result.status !== "succeeded") {
      throw new Error("Document activation failed.", { cause: result });
    }
    lifetime.registerDrain();
    const document = confirmed.bind(result.roots.document, lifetime.invoke);
    return { document, views: result.roots.views, close: lifetime.close };
  } catch (error) {
    try {
      await lifetime.close();
    } catch (cleanupError) {
      throw new DocumentCompositionStartError(error, cleanupError, () => lifetime.close());
    }
    throw error;
  }
}
