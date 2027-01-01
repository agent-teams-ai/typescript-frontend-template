import assert from "node:assert/strict";
import { test } from "node:test";
import { assemblyFor } from "@get-modular/assembly";
import { checkWiring, smoke } from "@get-modular/conformance";
import { createScope } from "@get-modular/resources";
import { createMemoryDocumentStore } from "@starter/document/memory";
import {
  ConfirmedDocumentCapability,
  documentIdentity,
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
    [`${documentIdentity.namespace}/document`]: `${documentIdentity.namespace}/document/portable`,
    [`${documentIdentity.namespace}/document-store`]: `${documentIdentity.namespace}/host-store/selected`,
    [`${documentIdentity.namespace}/document-confirmed`]: `${documentIdentity.namespace}/host-confirmed/selected`,
    [`${documentIdentity.namespace}/document-views`]: `${documentIdentity.namespace}/document-view/default`,
  },
  roots: [
    `${documentIdentity.namespace}/document/portable`,
    `${documentIdentity.namespace}/document-view/default`,
  ],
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
        [
          {
            ...oracle,
            providers: {
              ...oracle.providers,
              [`${documentIdentity.namespace}/document-store`]: "test/wrong",
            },
          },
        ],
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
        `abort:${documentIdentity.namespace}/document-view/default:cancelled`,
        `abort:${documentIdentity.namespace}/document/portable:cancelled`,
        `fail:${documentIdentity.namespace}/document-view/default:failed`,
        `fail:${documentIdentity.namespace}/document/portable:failed`,
        "none:root:succeeded",
      ],
    );
    assert.ok(steps.every((step) => step.report.complete));
  } finally {
    assert.equal((await owner.control.close()).complete, true);
  }
});
