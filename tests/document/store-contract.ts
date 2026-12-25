import assert from "node:assert/strict";
import { createDocument } from "@starter/document";
import type { DocumentStore } from "@starter/document-contracts";

/** The memory adapter also serves as the owner's in-memory reference fake. */
export { createMemoryDocumentStore as createDocumentStoreFake } from "@starter/document/memory";

type StoreCase = (store: DocumentStore) => Promise<void>;

/** One semantic suite for the reference fake and every storage. Each case gets an empty store. */
export const documentStoreSuite: Readonly<Record<string, StoreCase>> = {
  "snapshots a mutable command before deferring work": async (store) => {
    const command = { title: "Accepted input", expectedRevision: 0 };
    const pending = store.renameIfRevision(command);
    command.title = "Changed after invocation";
    command.expectedRevision = 50;
    assert.deepEqual(await pending, {
      status: "saved",
      document: { title: "Accepted input", revision: 1 },
    });
    assert.deepEqual(await store.load(), {
      status: "found",
      document: { title: "Accepted input", revision: 1 },
    });
  },
  "rejects stale writes and retains one successor": async (store) => {
    const api = createDocument(store);
    assert.deepEqual(await api.read(), { status: "empty" });
    assert.deepEqual(await api.rename({ title: "  ", expectedRevision: 0 }), {
      status: "invalid",
      field: "title",
    });
    assert.deepEqual(await api.rename({ title: "First", expectedRevision: -1 }), {
      status: "invalid",
      field: "expectedRevision",
    });
    assert.deepEqual(await api.read(), { status: "empty" });
    const initial = await api.rename({ title: " First ", expectedRevision: 0 });
    assert.ok(initial.status === "saved");
    assert.deepEqual(initial.document, { title: "First", revision: 1 });
    Reflect.set(initial.document, "title", "mutated outside the adapter");
    assert.deepEqual(await api.read(), {
      status: "found",
      document: { title: "First", revision: 1 },
    });
    assert.deepEqual(await api.rename({ title: "Stale", expectedRevision: 0 }), {
      status: "conflict",
      actualRevision: 1,
    });
    const concurrent = await Promise.all([
      api.rename({ title: "Next A", expectedRevision: 1 }),
      api.rename({ title: "Next B", expectedRevision: 1 }),
    ]);
    assert.deepEqual(concurrent.map((result) => result.status).toSorted(), ["conflict", "saved"]);
    const snapshot = await api.read();
    assert.ok(snapshot.status === "found");
    assert.equal(snapshot.document.revision, 2);
    assert.ok(["Next A", "Next B"].includes(snapshot.document.title));
  },
};
