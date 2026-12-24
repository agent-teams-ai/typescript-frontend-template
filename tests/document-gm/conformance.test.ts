import assert from "node:assert/strict";
import test from "node:test";
import { assemblyFor, entriesOf, implement } from "@get-modular/assembly";
import {
  checkNamespaces,
  checkWiring,
  isolate,
  smoke,
  type WiringOracle,
} from "@get-modular/conformance";
import type {
  DocumentApi,
  ReadDocumentResult,
  RenameDocumentResult,
} from "@starter/document-contracts";
import { documentEntry, documentGroup } from "@starter/document-gm";
import { borrowedStoreInput, prepareDocument } from "@starter/document-gm/host";
import { StoreCapability, type DocumentCapabilities } from "@starter/document-gm-contracts";
import { createDocumentStoreFake } from "../document/store-contract.ts";

// The Host's decisions, written independently of its completed plan.
const wiring: WiringOracle = {
  providers: {
    "starter/document": "starter/document/portable",
    "starter/document-store": "starter/host-store/selected",
  },
  roots: ["starter/document/portable"],
};
const declarations = [documentEntry.declaration, borrowedStoreInput.declaration];

await test("the static root has the declared namespace and independent provider/input/root oracle", async () => {
  assert.deepEqual(entriesOf([documentGroup]), [documentEntry]);
  checkNamespaces({ namespace: "starter", declarations });
  const preparation = await prepareDocument(assemblyFor<DocumentCapabilities>());
  if (preparation.status !== "prepared") {
    throw new Error("The production root did not prepare.", { cause: preparation });
  }
  checkWiring(preparation.composition, [wiring], { declarations });
  assert.throws(
    () => {
      checkWiring(
        preparation.composition,
        [
          {
            providers: { "starter/document": "starter/host-store/selected" },
            roots: ["starter/document/portable"],
          },
        ],
        { declarations },
      );
    },
    { code: "conformance.wiring.mismatch" },
  );
});

await test("isolate invokes the production entry through its real store contract", async () => {
  const store = createDocumentStoreFake();
  await using document = await isolate(documentEntry, { dependencies: { store } });
  assert.deepEqual(
    await document.instance.rename({ title: "Isolated document", expectedRevision: 0 }),
    {
      status: "saved",
      document: { title: "Isolated document", revision: 1 },
    },
  );
  assert.deepEqual(await document.instance.rename({ title: "Stale", expectedRevision: 0 }), {
    status: "conflict",
    actualRevision: 1,
  });
});

await test("smoke checks the exact static root and complete cleanup for baseline, failure and abort", async () => {
  const store = createDocumentStoreFake();
  const steps = await smoke({
    api: assemblyFor<DocumentCapabilities>(),
    compose: prepareDocument,
    inputs: { store: { [StoreCapability.id]: store } },
  });
  assert.deepEqual(
    steps.map(({ inject, at, outcome, report }) => ({
      inject,
      at,
      outcome,
      complete: report.complete,
    })),
    [
      { inject: "none", at: undefined, outcome: "succeeded", complete: true },
      { inject: "fail", at: "starter/document/portable", outcome: "failed", complete: true },
      { inject: "abort", at: "starter/document/portable", outcome: "cancelled", complete: true },
    ],
  );
  assert.deepEqual(await store.load(), { status: "empty" });
});

await test("a prototype-based capability is refused without calling any of its operations", async () => {
  let calls = 0;
  class PrototypeDocument implements DocumentApi {
    read(): Promise<ReadDocumentResult> {
      calls += 1;
      return Promise.resolve({ status: "empty" });
    }
    rename(): Promise<RenameDocumentResult> {
      calls += 1;
      return Promise.resolve({ status: "invalid", field: "title" });
    }
  }
  const malformed = implement<DocumentCapabilities>()(documentEntry.declaration, async () => {
    const instance = new PrototypeDocument();
    return { instance, capabilities: { "starter/document": instance } };
  });
  await assert.rejects(isolate(malformed, { dependencies: { store: createDocumentStoreFake() } }), {
    code: "conformance.ports.prototype-member",
  });
  assert.equal(calls, 0);
});
