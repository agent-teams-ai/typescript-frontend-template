import { declareModule } from "@get-modular/assembly";
import { StoreCapability } from "@starter/document-gm-contracts";

export const liveStoreDeclaration = declareModule({
  moduleId: "starter/host-store",
  implementationId: "starter/host-store/selected",
  owner: { authority: "starter", path: ["live-document-host"] },
  provides: [StoreCapability.provide()],
  slots: [],
});
