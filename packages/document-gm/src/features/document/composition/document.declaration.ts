import { declareModule } from "@get-modular/assembly";
import { required } from "@get-modular/core";
import { DocumentCapability, StoreCapability } from "@starter/document-gm-contracts";

export const documentDeclaration = declareModule({
  moduleId: "starter/document",
  implementationId: "starter/document/portable",
  owner: { authority: "starter", path: ["document"] },
  provides: [DocumentCapability.provide()],
  slots: [StoreCapability.slot("store", required())],
});
