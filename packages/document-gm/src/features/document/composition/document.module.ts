import { implement } from "@get-modular/assembly";
import { createDocument } from "@starter/document";
import { DocumentCapability, type DocumentCapabilities } from "@starter/document-gm-contracts";
import { documentDeclaration } from "./document.declaration.js";

export const documentEntry = implement<DocumentCapabilities>()(
  documentDeclaration,
  async ({ store }) => {
    const instance = createDocument(store);
    return { instance, capabilities: { [DocumentCapability.id]: instance } };
  },
);
