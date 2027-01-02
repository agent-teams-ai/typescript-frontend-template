import { declareModule } from "@get-modular/assembly";
import { documentIdentity, StoreCapability } from "@starter/document-gm-contracts";

export const borrowedStoreDeclaration = declareModule({
  moduleId: `${documentIdentity.namespace}/host-store`,
  implementationId: `${documentIdentity.namespace}/host-store/selected`,
  owner: {
    authority: documentIdentity.ownerAuthority,
    path: [...documentIdentity.ownerPath, "universal-host"],
  },
  provides: [StoreCapability.provide()],
  slots: [],
});
