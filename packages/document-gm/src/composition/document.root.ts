import type { Assembly } from "@get-modular/assembly";
import type { DocumentCapabilities } from "@starter/document-gm-contracts";
import { documentGroup } from "../features/document/composition/document.group.js";
import { documentEntry } from "../features/document/composition/document.module.js";
import { borrowedStoreInput } from "./host-store.inputs.js";

/** One static composition root, shared by production and the native conformance tools. */
export function prepareDocument(api: Assembly<DocumentCapabilities>) {
  return api.prepare({
    profileId: "starter/universal",
    modules: [documentGroup],
    roots: { document: documentEntry },
    inputs: { store: borrowedStoreInput },
  });
}
