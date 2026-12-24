import { createDocument } from "@starter/document";
import { createMemoryDocumentStore } from "@starter/document/memory";

const api = createDocument(createMemoryDocumentStore());
const invalid = await api.rename({ title: " ", expectedRevision: 0 });
if (invalid.status !== "invalid" || invalid.field !== "title") {
  throw new Error("The plain consumer did not receive a typed validation refusal.");
}
const saved = await api.rename({ title: " Portable ", expectedRevision: 0 });
if (
  saved.status !== "saved" ||
  saved.document.title !== "Portable" ||
  saved.document.revision !== 1
) {
  throw new Error("The plain consumer failed to create its first revision.");
}
const conflict = await api.rename({ title: "Stale", expectedRevision: 0 });
if (conflict.status !== "conflict" || conflict.actualRevision !== 1) {
  throw new Error("The plain consumer did not reject a stale write.");
}
