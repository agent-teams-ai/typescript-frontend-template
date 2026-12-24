import { assemblyFor } from "@get-modular/assembly";
import { createScope } from "@get-modular/resources";
import type {
  DocumentStore,
  RenameDocument,
  RenameDocumentResult,
} from "@starter/document-contracts";
import { StoreCapability, type DocumentCapabilities } from "@starter/document-gm-contracts";
import { prepareDocument } from "./document.root.js";

export { prepareDocument };
export { borrowedStoreInput } from "./host-store.inputs.js";

/** The Host owns the store; each prepared feature instance borrows it. */
export async function runDocument(
  store: DocumentStore,
  { title, expectedRevision }: RenameDocument,
): Promise<RenameDocumentResult> {
  const preparation = await prepareDocument(assemblyFor<DocumentCapabilities>());
  if (preparation.status !== "prepared") {
    throw new Error("Document composition was refused.", { cause: preparation });
  }
  const lifetime = createScope({ name: "document-host" });
  await using control = lifetime.control;
  void control;
  const result = await preparation.prepared.run({
    scope: lifetime.resources,
    inputs: { store: { [StoreCapability.id]: store } },
  });
  if (result.status !== "succeeded") {
    throw new Error("Document activation failed.", { cause: result });
  }
  return await result.roots.document.rename({ title, expectedRevision });
}
