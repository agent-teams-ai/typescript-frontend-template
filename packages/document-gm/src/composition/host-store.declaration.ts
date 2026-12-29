import { declareModule } from "@get-modular/assembly";
import { StoreCapability } from "@starter/document-gm-contracts";

export const borrowedStoreDeclaration = declareModule({
  moduleId: "starter/host-store",
  implementationId: "starter/host-store/selected",
  owner: { authority: "starter", path: ["universal-host"] },
  provides: [StoreCapability.provide()],
  slots: [],
});
