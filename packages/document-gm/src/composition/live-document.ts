import { assemblyFor, type ModuleEntry, type NoScope } from "@get-modular/assembly";
import type { ModuleDeclaration } from "@get-modular/core";
import type { Resources } from "@get-modular/resources";
import type {
  DocumentApi,
  DocumentStore,
  ReadDocumentResult,
  RenameDocument,
  RenameDocumentResult,
} from "@starter/document-contracts";
import { StoreCapability, type DocumentCapabilities } from "@starter/document-gm-contracts";
import type { CandidateDescription, PreparationPort } from "live-module-updates";
import { createResourcesPreparation } from "live-module-updates/resources";
import { borrowedStoreInput } from "./host-store.inputs.js";
import { operationResult } from "./document-results.js";

export { createLiveDocumentFacade, LiveDocumentError } from "./live-facade.js";
export type { LiveDocumentFailure } from "./live-facade.js";

export type DocumentOperation =
  | { readonly kind: "read" }
  | { readonly kind: "rename"; readonly command: RenameDocument };

export type DocumentOperationResult =
  | { readonly kind: "read"; readonly result: ReadDocumentResult }
  | { readonly kind: "rename"; readonly result: RenameDocumentResult };

export type LiveDocumentEntry =
  | ModuleEntry<DocumentCapabilities, ModuleDeclaration, DocumentApi, NoScope>
  | ModuleEntry<DocumentCapabilities, ModuleDeclaration, DocumentApi, Resources>;

class DocumentCustodyClosedError extends Error {
  readonly code = "document.custody.closed";
}

function requireOpen(resources: Resources): void {
  if (resources.signal.aborted) {
    throw new DocumentCustodyClosedError("Document generation custody is closed.", {
      cause: resources.signal.reason,
    });
  }
}

/** The Host selects trusted entries and owns the store; LMU owns generation scopes. */
export function createDocumentPreparation(
  store: DocumentStore,
  load: (
    candidate: CandidateDescription,
    resources: Resources,
  ) => LiveDocumentEntry | PromiseLike<LiveDocumentEntry>,
): PreparationPort<readonly [DocumentOperation], DocumentOperationResult> {
  return createResourcesPreparation(async ({ request }, resources) => {
    const document = await load(request.candidate, resources);
    requireOpen(resources);
    const preparation = await assemblyFor<DocumentCapabilities>().prepare({
      profileId: "starter/live-document",
      modules: [document],
      roots: { document },
      inputs: { store: borrowedStoreInput },
    });
    if (preparation.status !== "prepared") {
      throw new Error("Document generation composition was refused.", { cause: preparation });
    }
    requireOpen(resources);
    const result = await preparation.prepared.run({
      scope: resources,
      inputs: { store: { [StoreCapability.id]: store } },
    });
    if (result.status !== "succeeded") {
      throw new Error("Document generation activation failed.", { cause: result });
    }
    requireOpen(resources);
    return {
      invoke: async (_context, operation) =>
        operation.kind === "read"
          ? operationResult({ kind: "read", result: await result.roots.document.read() })
          : operationResult({
              kind: "rename",
              result: await result.roots.document.rename(operation.command),
            }),
    };
  });
}
