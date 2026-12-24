import { DocumentCapability, StoreCapability } from "@starter/document-gm-contracts";
import type { DocumentCapabilities, DocumentContracts } from "@starter/document-gm-contracts";
import type { DocumentApi, DocumentStore } from "@starter/document-contracts";

const descriptors: readonly DocumentContracts[] = [DocumentCapability, StoreCapability];
const store: DocumentStore = {
  load: () => Promise.resolve({ status: "empty" }),
  renameIfRevision: () => Promise.resolve({ status: "unavailable" }),
};
const api: DocumentApi = {
  read: store.load,
  rename: store.renameIfRevision,
};
const capabilities: DocumentCapabilities[typeof DocumentCapability.id]["value"] = api;
if (descriptors.length !== 2 || (await capabilities.read()).status !== "empty") {
  throw new Error("Independent GM contracts did not preserve the semantic port.");
}
