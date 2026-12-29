import { defineContract, type CapabilitiesOf } from "@get-modular/assembly";
import type { DocumentApi, DocumentStore } from "@starter/document-contracts";

export const DocumentCapability = defineContract<DocumentApi>()({
  id: "starter/document",
  revision: 1,
});

export const StoreCapability = defineContract<DocumentStore>()({
  id: "starter/document-store",
  revision: 1,
});

/** Complete public descriptor union, usable without an implementation or Host. */
export type DocumentContracts = typeof DocumentCapability | typeof StoreCapability;

export interface DocumentCapabilities
  extends CapabilitiesOf<typeof DocumentCapability>, CapabilitiesOf<typeof StoreCapability> {}
