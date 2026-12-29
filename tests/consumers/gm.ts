import assert from "node:assert/strict";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { createDocumentComposition } from "@starter/document-gm";

const composition = await createDocumentComposition(createMemoryDocumentStore());
try {
  const result = await composition.document.rename({ title: "Installed", expectedRevision: 0 });
  assert.equal(result.status, "saved");
} finally {
  await composition.close();
}
