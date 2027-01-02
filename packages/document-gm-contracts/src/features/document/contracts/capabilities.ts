import { defineContract, type CapabilitiesOf } from "@get-modular/assembly";
import type {
  ConfirmedDocument,
  ConfirmedDocumentViews,
  DocumentApi,
  DocumentStore,
} from "@starter/document-contracts";
import type { ReadonlyStore } from "@get-modular/observation";
import { documentIdentity } from "./identity.js";

export { documentIdentity } from "./identity.js";

export const DocumentCapability = defineContract<DocumentApi>()({
  id: `${documentIdentity.namespace}/document` as const,
  revision: 1,
});

export const StoreCapability = defineContract<DocumentStore>()({
  id: `${documentIdentity.namespace}/document-store` as const,
  revision: 1,
});

export interface ConfirmedDocumentSlice {
  readonly confirmed: ConfirmedDocument;
}

export const ConfirmedDocumentCapability = defineContract<ReadonlyStore<ConfirmedDocumentSlice>>()({
  id: `${documentIdentity.namespace}/document-confirmed` as const,
  revision: 1,
});

export const DocumentViewsCapability = defineContract<ConfirmedDocumentViews>()({
  id: `${documentIdentity.namespace}/document-views` as const,
  revision: 1,
});

/** Complete public descriptor union, usable without an implementation or Host. */
export type DocumentContracts =
  | typeof DocumentCapability
  | typeof StoreCapability
  | typeof ConfirmedDocumentCapability
  | typeof DocumentViewsCapability;

export interface DocumentCapabilities
  extends
    CapabilitiesOf<typeof DocumentCapability>,
    CapabilitiesOf<typeof StoreCapability>,
    CapabilitiesOf<typeof ConfirmedDocumentCapability>,
    CapabilitiesOf<typeof DocumentViewsCapability> {}
