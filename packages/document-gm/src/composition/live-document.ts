import { assemblyFor, type ModuleEntry } from "@get-modular/assembly";
import type { ModuleDeclaration } from "@get-modular/core";
import type { Resources } from "@get-modular/resources";
import type {
  DocumentApi,
  DocumentStore,
  RenameDocument,
  RenameDocumentResult,
} from "@starter/document-contracts";
import { StoreCapability, type DocumentCapabilities } from "@starter/document-gm-contracts";
import type { CandidateDescription, PreparationPort } from "live-module-updates";
import { createResourcesPreparation } from "live-module-updates/resources";
import { liveStoreInput } from "./live-host-store.inputs.js";

export type LiveDocumentEntry = ModuleEntry<DocumentCapabilities, ModuleDeclaration, DocumentApi>;

/**
 * Trusted, owner-admitted Document preparation for the existing rename use case.
 * The Host supplies exact admitted entries and owns state and publication ports.
 * LMU captures Resources custody before load; GM prepares before factory execution.
 * Artifact verification and dynamic graph admission remain with their Host owner.
 */
export function createDocumentPreparation(
  store: DocumentStore,
  load: (
    candidate: CandidateDescription,
    resources: Resources,
  ) => LiveDocumentEntry | PromiseLike<LiveDocumentEntry>,
): PreparationPort<readonly [RenameDocument], RenameDocumentResult> {
  return createResourcesPreparation(async ({ request }, resources) => {
    const document = await load(request.candidate, resources);
    const preparation = await assemblyFor<DocumentCapabilities>().prepare({
      profileId: "starter/live-document",
      modules: [document],
      roots: { document },
      inputs: { store: liveStoreInput },
    });
    if (preparation.status !== "prepared") {
      throw new Error("Document generation composition was refused.", { cause: preparation });
    }
    const result = await preparation.prepared.run({
      scope: resources,
      inputs: { store: { [StoreCapability.id]: store } },
    });
    if (result.status !== "succeeded") {
      throw new Error("Document generation activation failed.", { cause: result });
    }
    return { invoke: (_context, command) => result.roots.document.rename(command) };
  });
}
