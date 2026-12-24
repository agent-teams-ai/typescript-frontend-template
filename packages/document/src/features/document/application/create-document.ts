import type { DocumentApi, DocumentStore } from "@starter/document-contracts";
import { normalizeTitle } from "../domain/title.js";

export function createDocument(store: DocumentStore): DocumentApi {
  return {
    read: () => store.load(),
    rename: (command) => {
      const title = normalizeTitle(command.title);
      if (title === undefined) {
        return Promise.resolve({ status: "invalid", field: "title" });
      }
      if (!Number.isSafeInteger(command.expectedRevision) || command.expectedRevision < 0) {
        return Promise.resolve({ status: "invalid", field: "expectedRevision" });
      }
      return store.renameIfRevision({ title, expectedRevision: command.expectedRevision });
    },
  };
}
