import { assemblyFor } from "@get-modular/assembly";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { documentEntry, documentGroup, type DocumentCapabilities } from "@starter/document-gm";
import { runDocument } from "@starter/document-gm/host";

const store = createMemoryDocumentStore();
const first = await runDocument(store, { title: "Installed activation", expectedRevision: 0 });
const second = await runDocument(store, { title: "Reused Host state", expectedRevision: 1 });
if (first.status !== "saved" || second.status !== "saved" || second.document.revision !== 2) {
  throw new Error("Installed GM composition failed to preserve Host-owned state.");
}
const refused = await assemblyFor<DocumentCapabilities>().prepare({
  profileId: "consumer/missing-store",
  modules: [documentGroup],
  roots: { document: documentEntry },
  inputs: {},
});
if (refused.status !== "failed") {
  throw new Error("Installed GM composition accepted a missing required store.");
}
