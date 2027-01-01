import { declareModule, input } from "@get-modular/assembly";
import {
  ConfirmedDocumentCapability,
  documentIdentity,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";

const declaration = declareModule({
  moduleId: `${documentIdentity.namespace}/host-confirmed`,
  implementationId: `${documentIdentity.namespace}/host-confirmed/selected`,
  owner: {
    authority: documentIdentity.ownerAuthority,
    path: [...documentIdentity.ownerPath, "universal-host"],
  },
  provides: [ConfirmedDocumentCapability.provide()],
  slots: [],
});
export const confirmedInput = input<DocumentCapabilities>()(declaration);
