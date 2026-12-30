import { declareModule, implement } from "@get-modular/assembly";
import { required } from "@get-modular/core";
import { createDocument } from "@starter/document";
import {
  DocumentCapability,
  StoreCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";

/** A separately admitted generation preserves the portable Document behavior. */
const declaration = declareModule({
  moduleId: "starter/document",
  implementationId: "product/document/update-v2",
  owner: { authority: "starter", path: ["document"] },
  provides: [DocumentCapability.provide()],
  slots: [StoreCapability.slot("store", required())],
});
export const documentV2Entry = implement<DocumentCapabilities>()(declaration, async ({ store }) => {
  const instance = createDocument(store);
  return { instance, capabilities: { [DocumentCapability.id]: instance } };
});
