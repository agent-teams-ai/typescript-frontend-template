import assert from "node:assert/strict";
import { test } from "node:test";
import { assemblyFor } from "@get-modular/assembly";
import { checkWiring, smoke } from "@get-modular/conformance";
import { createScope } from "@get-modular/resources";
import { createMemoryDocumentStore } from "@starter/document/memory";
import {
  ConfirmedDocumentCapability,
  StoreCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";
import {
  borrowedStoreInput,
  confirmedInput,
  confirmedViewEntry,
  createConfirmedSession,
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
  if (result.status !== "prepared") {
    throw new Error("Document preparation failed");
  }
  const declarations = [
    documentEntry.declaration,
    confirmedViewEntry.declaration,
    borrowedStoreInput.declaration,
    confirmedInput.declaration,
  ];
  checkWiring(result.composition, [oracle], { declarations });
  assert.throws(
    () => {
      checkWiring(
        result.composition,
        [{ ...oracle, providers: { ...oracle.providers, "starter/document-store": "test/wrong" } }],
        { declarations },
      );
    },
    { code: "conformance.wiring.mismatch" },
  );
});

void test("the production Document root closes scopes after injected failures and aborts", async () => {
  const owner = createScope({ name: "document-smoke-owner" });
  try {
    const confirmed = createConfirmedSession(owner.resources);
    const steps = await smoke({
      api: assemblyFor<DocumentCapabilities>(),
      compose: prepareDocument,
      inputs: {
        store: { [StoreCapability.id]: createMemoryDocumentStore() },
        confirmed: { [ConfirmedDocumentCapability.id]: confirmed.readonly },
      },
    });
    assert.deepEqual(
      steps.map(({ inject, at, outcome }) => `${inject}:${at ?? "root"}:${outcome}`).toSorted(),
      [
        "abort:starter/document-view/default:cancelled",
        "abort:starter/document/portable:cancelled",
        "fail:starter/document-view/default:failed",
        "fail:starter/document/portable:failed",
        "none:root:succeeded",
      ],
    );
    assert.ok(steps.every((step) => step.report.complete));
  } finally {
    assert.equal((await owner.control.close()).complete, true);
  }
});
