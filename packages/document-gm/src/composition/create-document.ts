import { assemblyFor } from "@get-modular/assembly";
import { createStore } from "@get-modular/observation";
import type { DocumentApi, DocumentStore } from "@starter/document-contracts";
import {
  ConfirmedDocumentCapability,
  StoreCapability,
  type ConfirmedDocumentSlice,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";
import { prepareDocument } from "./document.root.js";
import { createDocumentLifetime } from "./document-lifetime.js";
import { readResult, renameResult } from "./document-results.js";

export { DocumentSessionClosedError } from "./document-lifetime.js";

class DocumentConfirmedError extends Error {
  readonly code = "document.confirmed.inconsistent";
}

class DocumentWriteUncertainError extends Error {
  readonly code = "document.write.uncertain";
}

/** The application owns the store and closes the composition when its session ends. */
export async function createDocumentComposition(store: DocumentStore) {
  const preparation = await prepareDocument(assemblyFor<DocumentCapabilities>());
  if (preparation.status !== "prepared") {
    throw new Error("Document composition was refused.", { cause: preparation });
  }
  const lifetime = createDocumentLifetime();
  try {
    const confirmed = createStore<ConfirmedDocumentSlice>(
      { confirmed: { status: "unloaded" } },
      {
        name: "document-confirmed",
        resources: lifetime.resources,
        reportError: (report) => {
          console.error("Document observation failure", report);
          return;
        },
      },
    );
    const accept = (
      value:
        | { readonly status: "empty" }
        | {
            readonly status: "found";
            readonly document: { readonly title: string; readonly revision: number };
          },
    ) => {
      const current = confirmed.read(["confirmed"]).values.confirmed;
      if (value.status === "empty") {
        if (current.status === "unloaded") {
          confirmed.set({ confirmed: value });
        }
        return;
      }
      if (current.status === "found") {
        if (value.document.revision < current.document.revision) {
          return;
        }
        if (value.document.revision === current.document.revision) {
          if (value.document.title !== current.document.title) {
            throw new DocumentConfirmedError(
              "Conflicting document contents for the same revision.",
            );
          }
          return;
        }
      }
      confirmed.set({ confirmed: value });
    };
    const result = await preparation.prepared.run({
      scope: lifetime.resources,
      inputs: {
        store: { [StoreCapability.id]: store },
        confirmed: { [ConfirmedDocumentCapability.id]: confirmed.readonly() },
      },
    });
    if (result.status !== "succeeded") {
      throw new Error("Document activation failed.", { cause: result });
    }
    lifetime.registerDrain();
    const selected = result.roots.document;
    let uncertain = false;
    let writeInProgress = false;
    const document: DocumentApi = {
      read: () =>
        lifetime.invoke(async () => {
          const value = readResult(await selected.read());
          if (value.status !== "unavailable") {
            accept(value);
          }
          return value;
        }),
      rename: (command) =>
        lifetime.invoke(async () => {
          if (uncertain) {
            throw new DocumentWriteUncertainError("A previous write has an uncertain outcome.");
          }
          if (writeInProgress) {
            return Object.freeze({ status: "refused", reason: "write-in-progress" } as const);
          }
          writeInProgress = true;
          try {
            const captured = Object.freeze({
              title: command.title,
              expectedRevision: command.expectedRevision,
            });
            try {
              const value = renameResult(await selected.rename(captured));
              if (value.status === "unavailable") {
                uncertain = true;
              }
              if (value.status === "saved") {
                accept({ status: "found", document: value.document });
              }
              return value;
            } catch (error) {
              uncertain = true;
              throw error;
            }
          } finally {
            writeInProgress = false;
          }
        }),
    };
    return { document, views: result.roots.views, close: lifetime.close };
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
