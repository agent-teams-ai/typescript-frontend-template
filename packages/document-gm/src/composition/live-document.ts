import { assemblyFor, type ModuleEntry, type NoScope } from "@get-modular/assembly";
import type { ModuleDeclaration } from "@get-modular/core";
import { required } from "@get-modular/core";
import type { Resources } from "@get-modular/resources";
import type {
  DocumentApi,
  DocumentCommandResult,
  DocumentStore,
  ReadDocumentResult,
  RenameDocument,
} from "@starter/document-contracts";
import {
  DocumentCapability,
  StoreCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";
import type { CandidateDescription, PreparationPort } from "live-module-updates";
import { createResourcesPreparation } from "live-module-updates/resources";
import { borrowedStoreInput } from "./host-store.inputs.js";
import { operationResult } from "./document-results.js";

export { createLiveDocumentFacade, LiveDocumentError } from "./live-facade.js";
/** The existing portable Document entry is selected by an admitted Host. */
export { documentEntry } from "../features/document/composition/document.module.js";
export { createLiveDocumentSession, LiveDocumentSessionStartError } from "./live-session.js";
export type { LiveSessionClose, LiveSessionRetry } from "./live-session.js";
export type { LiveDocumentFailure } from "./live-facade.js";

export type DocumentOperation =
  | { readonly kind: "read" }
  | { readonly kind: "rename"; readonly command: RenameDocument };

export type DocumentOperationResult =
  | { readonly kind: "read"; readonly result: ReadDocumentResult }
  | { readonly kind: "rename"; readonly result: DocumentCommandResult };

/** A generation provides Document and consumes the Host's required store only. */
type LiveDocumentDeclaration = Omit<ModuleDeclaration, "provides" | "slots"> & {
  readonly provides: readonly [
    ModuleDeclaration["provides"][number] & { readonly capabilityId: typeof DocumentCapability.id },
  ];
  readonly slots: readonly [
    ModuleDeclaration["slots"][number] & {
      readonly capabilityId: typeof StoreCapability.id;
      readonly cardinality: { readonly kind: "required" };
    },
  ];
};
export type LiveDocumentEntry =
  | ModuleEntry<DocumentCapabilities, LiveDocumentDeclaration, DocumentApi, NoScope>
  | ModuleEntry<DocumentCapabilities, LiveDocumentDeclaration, DocumentApi, Resources>;

class DocumentCustodyClosedError extends Error {
  readonly code = "document.custody.closed";
}

class DocumentAdmissionError extends Error {
  readonly code = "document.admission.invalid";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compatible(
  actual: unknown,
  expected: ModuleDeclaration["provides"][number]["compatibility"],
): boolean {
  return (
    isRecord(actual) &&
    actual.family === expected.family &&
    actual.familyVersion === expected.familyVersion &&
    actual.token === expected.token
  );
}

function requireCandidate(candidate: unknown): void {
  if (
    !isRecord(candidate) ||
    !isRecord(candidate.contract) ||
    candidate.contract.id !== DocumentCapability.id ||
    candidate.contract.revision !== String(DocumentCapability.revision)
  ) {
    throw new DocumentAdmissionError(
      "The candidate does not declare the admitted Document contract.",
    );
  }
}

function requireDeclaration(entry: unknown): void {
  if (!isRecord(entry) || !isRecord(entry.declaration)) {
    throw new DocumentAdmissionError("The generation declaration is missing or malformed.");
  }
  const declaration = entry.declaration;
  const provider = DocumentCapability.provide();
  const store = StoreCapability.slot("store", required());
  const supplied = declaration.provides;
  const slots = declaration.slots;
  if (!Array.isArray(supplied) || !Array.isArray(slots)) {
    throw new DocumentAdmissionError("The generation declaration is missing or malformed.");
  }
  const provided: unknown = supplied[0];
  const slot: unknown = slots[0];
  if (
    supplied.length !== 1 ||
    slots.length !== 1 ||
    !isRecord(provided) ||
    provided.capabilityId !== provider.capabilityId ||
    !compatible(provided.compatibility, provider.compatibility) ||
    !isRecord(slot) ||
    slot.slotId !== store.slotId ||
    slot.capabilityId !== store.capabilityId ||
    !compatible(slot.compatibility, store.compatibility) ||
    !isRecord(slot.cardinality) ||
    slot.cardinality.kind !== "required"
  ) {
    throw new DocumentAdmissionError(
      "The generation does not match the admitted Document and Store contracts.",
    );
  }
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
    requireCandidate(request.candidate);
    const document = await load(request.candidate, resources);
    requireOpen(resources);
    requireDeclaration(document);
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
