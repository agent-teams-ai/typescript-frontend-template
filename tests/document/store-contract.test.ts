import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { declareModule } from "@get-modular/assembly";
import { checkNamespaces, runContractSuite } from "@get-modular/conformance";
import { createDocument } from "@starter/document";
import { createFileDocumentStore } from "@starter/document/node";
import type { DocumentStore } from "@starter/document-contracts";
import { StoreCapability } from "@starter/document-gm-contracts";
import { createDocumentStoreFake, documentStoreSuite } from "./store-contract.ts";

const adapters: Readonly<Record<string, (path: string) => DocumentStore>> = {
  "memory-reference": () => createDocumentStoreFake(),
  file: (path) => createFileDocumentStore(path),
};

for (const [name, createStore] of Object.entries(adapters)) {
  const declaration = declareModule({
    moduleId: "starter/document-store",
    implementationId: `starter/document-store/${name}`,
    owner: { authority: "starter", path: ["document-store"] },
    provides: [StoreCapability.provide()],
    slots: [],
  });
  checkNamespaces({ namespace: "starter", declarations: [declaration] });
  runContractSuite(
    documentStoreSuite,
    {
      name,
      declaration,
      create: async ({ resources }) => {
        const root = await resources.setup({
          name: "store-case-directory",
          setup: () => mkdtemp(join(tmpdir(), "starter-store-contract-")),
          cleanup: (directory) => rm(directory, { recursive: true, force: true }),
        });
        return createStore(join(root, "document.json"));
      },
    },
    test,
  );
}

await test("invalid input is rejected before the application calls storage", async () => {
  const store: DocumentStore = {
    load() {
      throw new Error("Storage must not be called.");
    },
    renameIfRevision() {
      throw new Error("Storage must not be called.");
    },
  };
  const api = createDocument(store);
  assert.deepEqual(await api.rename({ title: "x".repeat(121), expectedRevision: 0 }), {
    status: "invalid",
    field: "title",
  });
  assert.deepEqual(
    await api.rename({ title: "Valid", expectedRevision: Number.POSITIVE_INFINITY }),
    { status: "invalid", field: "expectedRevision" },
  );
});

await test("a new file adapter restores the completed state after the previous instance is discarded", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "starter-restart-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "document.json");
  const first = createDocument(createFileDocumentStore(path));
  assert.equal((await first.rename({ title: "Retained", expectedRevision: 0 })).status, "saved");
  const restarted = createDocument(createFileDocumentStore(path));
  assert.deepEqual(await restarted.read(), {
    status: "found",
    document: { title: "Retained", revision: 1 },
  });
  assert.deepEqual(await restarted.rename({ title: "After restart", expectedRevision: 1 }), {
    status: "saved",
    document: { title: "After restart", revision: 2 },
  });
});

await test("corrupt persisted state is reported unavailable and preserved without a replacement", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "starter-corrupt-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "document.json");
  const corrupt = '{"title":"retained invalid state","revision":-1}\n';
  await writeFile(path, corrupt);
  const api = createDocument(createFileDocumentStore(path));
  assert.deepEqual(await api.read(), { status: "unavailable" });
  assert.deepEqual(await api.rename({ title: "Do not overwrite", expectedRevision: 0 }), {
    status: "unavailable",
  });
  assert.equal(await readFile(path, "utf8"), corrupt);
});

await test("an IO failure preserves the completed file and leaves no owned temporary file", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "starter-io-refusal-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  // The supported Linux filesystem accepts this basename; its longer private temporary does not fit NAME_MAX.
  const filename = `${"d".repeat(235)}.json`;
  const path = join(root, filename);
  const retained = '{"title":"Retained before IO failure","revision":1}\n';
  await writeFile(path, retained);
  const api = createDocument(createFileDocumentStore(path));
  assert.deepEqual(await api.rename({ title: "Refused replacement", expectedRevision: 1 }), {
    status: "unavailable",
  });
  assert.equal(await readFile(path, "utf8"), retained);
  assert.deepEqual(await readdir(root), [filename]);
});

await test("revision exhaustion preserves state and gives stale callers a conflict", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "starter-revision-exhaustion-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, "document.json");
  const snapshot = { title: "Last revision", revision: Number.MAX_SAFE_INTEGER };
  const retained = `${JSON.stringify(snapshot)}\n`;
  await writeFile(path, retained);
  const api = createDocument(createFileDocumentStore(path));
  assert.deepEqual(await api.rename({ title: "Stale", expectedRevision: snapshot.revision - 1 }), {
    status: "conflict",
    actualRevision: snapshot.revision,
  });
  assert.deepEqual(await api.rename({ title: "Exhausted", expectedRevision: snapshot.revision }), {
    status: "unavailable",
  });
  assert.deepEqual(await api.read(), { status: "found", document: snapshot });
  assert.equal(await readFile(path, "utf8"), retained);
});
