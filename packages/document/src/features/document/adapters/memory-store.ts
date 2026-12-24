import type { DocumentSnapshot, DocumentStore } from "@starter/document-contracts";
import { nextRevision } from "../domain/revision.js";

export function createMemoryDocumentStore(): DocumentStore {
  let document: DocumentSnapshot | undefined;
  return {
    load: () =>
      Promise.resolve(
        document === undefined
          ? { status: "empty" }
          : { status: "found", document: { ...document } },
      ),
    renameIfRevision: ({ title, expectedRevision }) => {
      const next = nextRevision(document?.revision ?? 0, expectedRevision);
      if (next.status !== "next") {
        return Promise.resolve(next);
      }
      document = { title, revision: next.revision };
      return Promise.resolve({ status: "saved", document: { ...document } });
    },
  };
}
