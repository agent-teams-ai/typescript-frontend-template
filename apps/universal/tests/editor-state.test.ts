import assert from "node:assert/strict";
import test from "node:test";
import { createDocument } from "@starter/document";
import { createMemoryDocumentStore } from "@starter/document/memory";
import type {
  DocumentApi,
  ReadDocumentResult,
  RenameDocumentResult,
} from "@starter/document-contracts";
import { createEditorModel } from "../src/components/DocumentEditorState/editorModel.ts";

function deferred<T>() {
  let complete!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    complete = resolve;
  });
  return { promise, resolve: complete };
}

void test("loads an existing revision and ignores duplicate saves while pending", async () => {
  const document = createDocument(createMemoryDocumentStore());
  for (let revision = 0; revision < 7; revision++) {
    const result = await document.rename({
      title: `Title ${revision + 1}`,
      expectedRevision: revision,
    });
    assert.equal(result.status, "saved");
  }
  const pending = deferred<void>();
  const calls: number[] = [];
  const api: DocumentApi = {
    read: document.read,
    async rename(command) {
      calls.push(command.expectedRevision);
      await pending.promise;
      return document.rename(command);
    },
  };
  const model = createEditorModel(api);
  await model.load();
  assert.deepEqual(
    { title: model.getSnapshot().title, revision: model.getSnapshot().saved?.revision },
    { title: "Title 7", revision: 7 },
  );
  model.setTitle("Changed");
  const first = model.save();
  await model.save();
  assert.deepEqual(calls, [7]);
  pending.resolve();
  await first;
  assert.equal(model.getSnapshot().saved?.revision, 8);
  assert.deepEqual(await document.read(), {
    status: "found",
    document: { title: "Changed", revision: 8 },
  });
  assert.equal(model.getSnapshot().phase, "ready");
});

void test("conflict preserves the draft until an explicit choice", async () => {
  const document = createDocument(createMemoryDocumentStore());
  const first = createEditorModel(document);
  const second = createEditorModel(document);
  await Promise.all([first.load(), second.load()]);
  first.setTitle("Other");
  await first.save();
  second.setTitle("My draft");
  await second.save();
  assert.equal(second.getSnapshot().phase, "conflict");
  assert.equal(second.getSnapshot().title, "My draft");
  await second.review();
  assert.equal(second.getSnapshot().latest?.title, "Other");
  second.keepEditing();
  assert.equal(second.getSnapshot().title, "My draft");
  assert.equal(second.getSnapshot().saved?.revision, 1);
  await second.save();
  assert.deepEqual(second.getSnapshot().saved, { title: "My draft", revision: 2 });
});

void test("read failure is not empty and unknown write requires reconciliation", async () => {
  const document = createDocument(createMemoryDocumentStore());
  let unavailable = true;
  let writes = 0;
  const api: DocumentApi = {
    read: async () => (unavailable ? { status: "unavailable" } : document.read()),
    rename: async (command) => {
      writes++;
      await document.rename(command);
      throw new Error("reply lost");
    },
  };
  const model = createEditorModel(api);
  await model.load();
  assert.equal(model.getSnapshot().phase, "read-error");
  model.setTitle("Ignored");
  await model.save();
  assert.equal(writes, 0);
  unavailable = false;
  await model.load();
  model.setTitle("Possibly saved");
  await model.save();
  assert.equal(model.getSnapshot().phase, "unknown");
  await model.save();
  assert.equal(writes, 1);
  await model.review();
  assert.equal(model.getSnapshot().latest?.title, "Possibly saved");
  model.useLatest();
  assert.equal(model.getSnapshot().saved?.revision, 1);
});

void test("disposed model ignores late read and late save results", async () => {
  const read = deferred<ReadDocumentResult>();
  const save = deferred<RenameDocumentResult>();
  const old = createEditorModel({ read: () => read.promise, rename: () => save.promise });
  const loading = old.load();
  old.dispose();
  const current = createEditorModel(createDocument(createMemoryDocumentStore()));
  await current.load();
  current.setTitle("Current");
  read.resolve({ status: "found", document: { title: "Old", revision: 4 } });
  await loading;
  assert.equal(current.getSnapshot().title, "Current");
  const stale = createEditorModel({
    read: async () => ({ status: "empty" }),
    rename: () => save.promise,
  });
  await stale.load();
  stale.setTitle("Old");
  const writing = stale.save();
  stale.dispose();
  save.resolve({ status: "saved", document: { title: "Old", revision: 1 } });
  await writing;
  assert.equal(current.getSnapshot().title, "Current");
  assert.equal(stale.getSnapshot().phase, "saving");
});
