import assert from "node:assert/strict";
import { test } from "node:test";
import { assemblyFor } from "@get-modular/assembly";
import { checkWiring } from "@get-modular/conformance";
import type { DocumentCapabilities } from "@starter/document-gm-contracts";
import {
  borrowedStoreInput,
  confirmedInput,
  confirmedViewEntry,
  documentEntry,
  prepareDocument,
} from "@starter/document-gm/testing";

// Independent expectations for the production root, not derived from its plan.
const oracle = {
  providers: {
    "starter/document": "starter/document/portable",
    "starter/document-store": "starter/host-store/selected",
    "starter/document-confirmed": "starter/host-confirmed/selected",
    "starter/document-views": "starter/document-view/default",
  },
  roots: ["starter/document/portable", "starter/document-view/default"],
};

void test("the production Document composition selects its expected providers", async () => {
  const result = await prepareDocument(assemblyFor<DocumentCapabilities>());
  assert.equal(result.status, "prepared");
  if (result.status !== "prepared") throw new Error("Document preparation failed");
  const declarations = [
    documentEntry.declaration,
    confirmedViewEntry.declaration,
    borrowedStoreInput.declaration,
    confirmedInput.declaration,
  ];
  checkWiring(result.composition, [oracle], { declarations });
  assert.throws(
    () =>
      checkWiring(
        result.composition,
        [{ ...oracle, providers: { ...oracle.providers, "starter/document-store": "test/wrong" } }],
        { declarations },
      ),
    { code: "conformance.wiring.mismatch" },
  );
});
