import type {
  DocumentSnapshot,
  DocumentStore,
  StoreRenameResult,
} from "@starter/document-contracts";

const snapshot: DocumentSnapshot = { title: "Contract consumer", revision: 1 };
const refusal: StoreRenameResult = { status: "conflict", actualRevision: snapshot.revision };
const store: DocumentStore = {
  load: () => Promise.resolve({ status: "found", document: snapshot }),
  renameIfRevision: () => Promise.resolve(refusal),
};
if ((await store.load()).status !== "found") {
  throw new Error("Contract declarations did not describe the expected snapshot.");
}
const contractModule = await import("@starter/document-contracts");
if (Object.keys(contractModule).length !== 0) {
  throw new Error("The contracts-only package unexpectedly contains runtime behavior.");
}
