import { declareModule, input } from "@get-modular/assembly";
import {
  ConfirmedDocumentCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";

const declaration = declareModule({
  moduleId: "starter/host-confirmed",
  implementationId: "starter/host-confirmed/selected",
  owner: { authority: "starter", path: ["universal-host"] },
  provides: [ConfirmedDocumentCapability.provide()],
  slots: [],
});
export const confirmedInput = input<DocumentCapabilities>()(declaration);
