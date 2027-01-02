import { declareModule } from "@get-modular/assembly";
import { required } from "@get-modular/core";
import {
  documentIdentity,
  DocumentCapability,
  StoreCapability,
} from "@starter/document-gm-contracts";

export const documentDeclaration = declareModule({
  moduleId: `${documentIdentity.namespace}/document`,
  implementationId: `${documentIdentity.namespace}/document/portable`,
  owner: {
    authority: documentIdentity.ownerAuthority,
    path: [...documentIdentity.ownerPath, "document"],
  },
  provides: [DocumentCapability.provide()],
  slots: [StoreCapability.slot("store", required())],
});
