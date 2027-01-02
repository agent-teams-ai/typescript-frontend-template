import type { Assembly } from "@get-modular/assembly";
import { documentIdentity, type DocumentCapabilities } from "@starter/document-gm-contracts";
import { documentGroup } from "../features/document/composition/document.group.js";
import { documentEntry } from "../features/document/composition/document.module.js";
import { borrowedStoreInput } from "./host-store.inputs.js";
import { confirmedInput } from "./host-confirmed.inputs.js";
import { confirmedViewEntry } from "./confirmed-view.js";

/** One static composition root, shared by production and the native conformance tools. */
export function prepareDocument(api: Assembly<DocumentCapabilities>) {
  return api.prepare({
    profileId: `${documentIdentity.namespace}/universal`,
    modules: [documentGroup, confirmedViewEntry],
    roots: { document: documentEntry, views: confirmedViewEntry },
    inputs: { store: borrowedStoreInput, confirmed: confirmedInput },
  });
}
