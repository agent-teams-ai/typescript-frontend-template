import { createStore } from "@get-modular/observation";
import type { Resources } from "@get-modular/resources";
import type { DocumentApi } from "@starter/document-contracts";
import type { ConfirmedDocumentSlice } from "@starter/document-gm-contracts";
import { readResult, renameResult } from "./document-results.js";

class DocumentConfirmedError extends Error {
  readonly code = "document.confirmed.inconsistent";
}

class DocumentWriteUncertainError extends Error {
  readonly code = "document.write.uncertain";
}

/** Owns only confirmed state and command policy; caller owns the resources and dispatcher. */
export function createConfirmedSession(resources: Resources) {
  const confirmed = createStore<ConfirmedDocumentSlice>(
    { confirmed: { status: "unloaded" } },
    {
      name: "document-confirmed",
      resources,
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
          throw new DocumentConfirmedError("Conflicting document contents for the same revision.");
        }
        return;
      }
    }
    confirmed.set({ confirmed: value });
  };
  let bound = false;
  const bind = (
    selected: DocumentApi,
    invoke: <T>(call: () => Promise<T>) => Promise<T>,
    isPreEntryRefusal: (error: unknown) => boolean = () => false,
  ): DocumentApi => {
    if (bound) {
      throw new Error("The confirmed session already has a dispatcher.");
    }
    bound = true;
    let uncertain = false;
    let writeInProgress = false;
    return {
      read: () =>
        invoke(async () => {
          const value = readResult(await selected.read());
          if (value.status !== "unavailable") {
            accept(value);
          }
          return value;
        }),
      rename: (command) =>
        invoke(async () => {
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
              if (isPreEntryRefusal(error)) {
                return Object.freeze({
                  status: "refused",
                  reason: "generation-unavailable",
                } as const);
              }
              uncertain = true;
              throw error;
            }
          } finally {
            writeInProgress = false;
          }
        }),
    };
  };
  return { readonly: confirmed.readonly(), bind };
}
