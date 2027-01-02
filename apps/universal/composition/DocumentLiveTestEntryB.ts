import { declareModule, implement } from "@get-modular/assembly";
import { required } from "@get-modular/core";
import { scoped } from "@get-modular/resources";
import { createDocument } from "@starter/document";
import {
  documentIdentity,
  DocumentCapability,
  StoreCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";

/** A second TEST generation uses the same portable Document and a scoped resource. */
const declaration = declareModule({
  moduleId: `${documentIdentity.namespace}/document`,
  implementationId: "test/document/b",
  owner: {
    authority: documentIdentity.ownerAuthority,
    path: [...documentIdentity.ownerPath, "document"],
  },
  provides: [DocumentCapability.provide()],
  slots: [StoreCapability.slot("store", required())],
});
export function createDocumentTestEntryB(finalized: () => void) {
  return implement<DocumentCapabilities>()(
    declaration,
    async ({ store }, { resources }) => {
      await resources.setup({
        name: "test-generation-lifetime",
        setup: () => new AbortController(),
        cleanup: (controller) => {
          controller.abort();
          finalized();
        },
      });
      const instance = createDocument(store);
      return { instance, capabilities: { [DocumentCapability.id]: instance } };
    },
    scoped,
  );
}
