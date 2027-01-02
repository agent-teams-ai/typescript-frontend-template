/** Test-only access to the static composition and its Host lifetime. */
export { documentEntry } from "../features/document/composition/document.module.js";
export { documentGroup } from "../features/document/composition/document.group.js";
export { confirmedViewEntry } from "./confirmed-view.js";
export { createDocumentLifetime } from "./document-lifetime.js";
export { createLiveDocumentSessionForTest } from "./live-session.js";
export { operationResult, readResult, renameResult } from "./document-results.js";
export { createDocumentCompositionWithLifetime as createDocumentCompositionForTest } from "./create-document-internal.js";
export { prepareDocument } from "./document.root.js";
export { borrowedStoreInput } from "./host-store.inputs.js";
export { confirmedInput } from "./host-confirmed.inputs.js";
export { createConfirmedSession } from "./confirmed-session.js";
