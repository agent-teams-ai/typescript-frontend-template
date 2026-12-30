import assert from "node:assert/strict";
import test from "node:test";
import { createDocument } from "@starter/document";
import { createMemoryDocumentStore } from "@starter/document/memory";
import type {
  DocumentApi,
  ConfirmedDocument,
  ReadDocumentResult,
  RenameDocumentResult,
} from "@starter/document-contracts";
import { createEditorModel as createModel } from "../src/components/DocumentEditorState/editorModel.ts";

/** A controlled confirmed owner for model-only tests. Integration uses the real GM view. */
function createEditorModel(document: DocumentApi) {
  let confirmed: ConfirmedDocument = { status: "unloaded" };
  const listeners = new Set<() => void>();
  const update = (next: ConfirmedDocument) => {
    confirmed = next;
    for (const listener of listeners) {
      listener();
    }
  };
  const api: DocumentApi = {
    read: async () => {
      const result = await document.read();
      if (result.status !== "unavailable") {
        update(result);
      }
      return result;
    },
    rename: async (command) => {
      const result = await document.rename(command);
      if (result.status === "saved") {
        update({ status: "found", document: result.document });
      }
      return result;
    },
  };
  return createModel(api, {
    getSnapshot: () => confirmed,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close: async () => {
      listeners.clear();
    },
  });
}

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

void test("a pending save never replaces a newer draft, including an uncertain outcome", async () => {
  for (const outcome of ["saved", "conflict", "unknown", "invalid"] as const) {
    const pending = deferred<RenameDocumentResult>();
    const model = createEditorModel({
      read: async () => ({ status: "empty" }),
      rename: () => pending.promise,
    });
    await model.load();
    model.setTitle("Submitted");
    const saving = model.save();
    model.setTitle("Newer draft");
    pending.resolve(
      outcome === "saved"
        ? { status: "saved", document: { title: "Submitted", revision: 1 } }
        : outcome === "conflict"
          ? { status: "conflict", actualRevision: 1 }
          : outcome === "invalid"
            ? { status: "invalid", field: "title" }
            : { status: "unavailable" },
    );
    await saving;
    assert.equal(model.getSnapshot().title, "Newer draft");
    assert.equal(
      model.getSnapshot().phase,
      outcome === "saved" || outcome === "invalid" ? "ready" : outcome,
    );
    if (outcome === "invalid") {
      assert.equal(model.getSnapshot().error, "");
      assert.equal(model.getSnapshot().canSave, true);
    }
    if (outcome === "saved") {
      assert.equal(model.getSnapshot().saved?.revision, 1);
      assert.equal(model.getSnapshot().canSave, true);
    }
    model.dispose();
  }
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
  second.keepEditing(second.getSnapshot().latest?.revision ?? 0);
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
  model.useLatest(model.getSnapshot().latest?.revision ?? 0);
  model.keepEditing(model.getSnapshot().latest?.revision ?? 0);
  await model.load();
  assert.equal(model.getSnapshot().phase, "unknown");
  model.setTitle("Kept locally");
  assert.equal(model.getSnapshot().title, "Kept locally");
  assert.equal(model.getSnapshot().canSave, false);
  await model.save();
  assert.equal(writes, 1);
});

void test("disposed model ignores late read and late save results", async () => {
  const read = deferred<ReadDocumentResult>();
  const save = deferred<RenameDocumentResult>();
  const old = createEditorModel({ read: () => read.promise, rename: () => save.promise });
  const loading = old.load();
  const oldSnapshot = old.getSnapshot();
  old.dispose();
  const current = createEditorModel(createDocument(createMemoryDocumentStore()));
  await current.load();
  current.setTitle("Current");
  read.resolve({ status: "found", document: { title: "Old", revision: 4 } });
  await loading;
  assert.equal(old.getSnapshot(), oldSnapshot);
  assert.equal(current.getSnapshot().title, "Current");
  const stale = createEditorModel({
    read: async () => ({ status: "empty" }),
    rename: () => save.promise,
  });
  await stale.load();
  stale.setTitle("Old");
  const writing = stale.save();
  const savingSnapshot = stale.getSnapshot();
  stale.dispose();
  save.resolve({ status: "saved", document: { title: "Old", revision: 1 } });
  await writing;
  assert.equal(current.getSnapshot().title, "Current");
  assert.equal(stale.getSnapshot(), savingSnapshot);
  assert.equal(stale.getSnapshot().phase, "saving");
  current.dispose();
});

void test("disposal revokes retained commands and subscriptions without erasing the snapshot", async () => {
  let reads = 0;
  let writes = 0;
  const model = createEditorModel({
    read: async () => {
      reads++;
      return { status: "empty" };
    },
    rename: async () => {
      writes++;
      return { status: "unavailable" };
    },
  });
  await model.load();
  model.setTitle("Queued draft");
  const snapshot = model.getSnapshot();
  let notifications = 0;
  model.subscribe(() => notifications++);
  model.dispose();
  model.dispose();
  model.subscribe(() => notifications++);
  model.setTitle("Stale edit");
  await model.save();
  await model.load();
  await model.retry();
  await model.review();
  model.useLatest(model.getSnapshot().latest?.revision ?? 0);
  model.keepEditing(model.getSnapshot().latest?.revision ?? 0);
  assert.equal(reads, 1);
  assert.equal(writes, 0);
  assert.equal(notifications, 0);
  assert.equal(model.getSnapshot(), snapshot);
});

void test("closed retry, review and resolution choices cannot reactivate a lifetime", async () => {
  let reads = 0;
  const failed = createEditorModel({
    read: async () => {
      reads++;
      return { status: "unavailable" };
    },
    rename: async () => ({ status: "conflict", actualRevision: 3 }),
  });
  await failed.load();
  const failedSnapshot = failed.getSnapshot();
  failed.dispose();
  await failed.retry();
  assert.equal(reads, 1);
  assert.equal(failed.getSnapshot(), failedSnapshot);

  const conflicted = createEditorModel({
    read: async () => {
      reads++;
      return { status: "found", document: { title: "Latest", revision: 3 } };
    },
    rename: async () => ({ status: "conflict", actualRevision: 1 }),
  });
  await conflicted.load();
  conflicted.setTitle("Draft");
  await conflicted.save();
  const unknownSnapshot = conflicted.getSnapshot();
  conflicted.dispose();
  await conflicted.review();
  assert.equal(reads, 2);
  assert.equal(conflicted.getSnapshot(), unknownSnapshot);

  const reviewing = createEditorModel({
    read: async () => ({ status: "found", document: { title: "Latest", revision: 3 } }),
    rename: async () => ({ status: "conflict", actualRevision: 3 }),
  });
  await reviewing.load();
  reviewing.setTitle("Draft");
  await reviewing.save();
  await reviewing.review();
  const reviewSnapshot = reviewing.getSnapshot();
  reviewing.dispose();
  reviewing.useLatest(reviewing.getSnapshot().latest?.revision ?? 0);
  reviewing.keepEditing(reviewing.getSnapshot().latest?.revision ?? 0);
  assert.equal(reviewing.getSnapshot(), reviewSnapshot);
});

void test("disposal during notification prevents the pending API dispatch", async () => {
  let reads = 0;
  let writes = 0;
  const api: DocumentApi = {
    read: async () => {
      reads++;
      return { status: "empty" };
    },
    rename: async () => {
      writes++;
      return { status: "unavailable" };
    },
  };
  const loading = createEditorModel(api);
  loading.subscribe(loading.dispose);
  await loading.load();
  assert.equal(reads, 0);
  const saving = createEditorModel(api);
  await saving.load();
  saving.setTitle("Draft");
  saving.subscribe(saving.dispose);
  await saving.save();
  assert.equal(reads, 1);
  assert.equal(writes, 0);
});

void test("save eligibility is shared by normalization and dispatch while invalid input still reports an error", async () => {
  const document = createDocument(createMemoryDocumentStore());
  await document.rename({ title: "Saved title", expectedRevision: 0 });
  let writes = 0;
  const model = createEditorModel({
    read: document.read,
    rename: async (command) => {
      writes++;
      return document.rename(command);
    },
  });
  assert.equal(model.getSnapshot().canSave, false);
  await model.load();
  assert.equal(model.getSnapshot().canSave, false);
  model.setTitle("  Saved title  ");
  assert.equal(model.getSnapshot().canSave, false);
  await model.save();
  assert.equal(writes, 0);
  model.setTitle("  Changed title  ");
  assert.equal(model.getSnapshot().canSave, true);
  const save = model.save();
  assert.equal(model.getSnapshot().canSave, false);
  await save;
  assert.equal(model.getSnapshot().title, "Changed title");
  assert.equal(model.getSnapshot().canSave, false);
  model.setTitle("   ");
  assert.equal(model.getSnapshot().canSave, true);
  await model.save();
  assert.equal(model.getSnapshot().error, "Enter a valid document title.");
  assert.equal(model.getSnapshot().canSave, true);
  assert.equal(writes, 2);
  model.dispose();
});

void test("late review failure cannot publish after disposal", async () => {
  const review = Promise.withResolvers<ReadDocumentResult>();
  let reads = 0;
  const model = createEditorModel({
    read: async () => {
      reads++;
      return reads === 1 ? { status: "empty" } : review.promise;
    },
    rename: async () => ({ status: "conflict", actualRevision: 1 }),
  });
  await model.load();
  model.setTitle("Draft");
  await model.save();
  const reviewing = model.review();
  const snapshot = model.getSnapshot();
  let notifications = 0;
  model.subscribe(() => notifications++);
  model.dispose();
  review.reject(new Error("late read failure"));
  await reviewing;
  assert.equal(model.getSnapshot(), snapshot);
  assert.equal(notifications, 0);
});

void test("pre-entry module refusal retains the draft and allows a safe retry", async () => {
  const document = createDocument(createMemoryDocumentStore());
  let refused = true;
  const model = createEditorModel({
    read: document.read,
    rename: async (command) =>
      refused ? { status: "refused", reason: "generation-unavailable" } : document.rename(command),
  });
  try {
    await model.load();
    model.setTitle("Draft");
    await model.save();
    assert.equal(model.getSnapshot().phase, "ready");
    assert.equal(model.getSnapshot().title, "Draft");
    assert.match(model.getSnapshot().error, /active module/u);
    refused = false;
    await model.save();
    assert.deepEqual(model.getSnapshot().saved, { title: "Draft", revision: 1 });
  } finally {
    model.dispose();
  }
});

void test("a canonicalizing generation clears the saved draft and preserves a newer draft", async () => {
  for (const changeDuringSave of [false, true]) {
    const pending = deferred<RenameDocumentResult>();
    const model = createEditorModel({
      read: async () => ({ status: "empty" }),
      rename: () => pending.promise,
    });
    await model.load();
    const submitted = "Cafe\u0301";
    model.setTitle(submitted);
    const saving = model.save();
    if (changeDuringSave) {
      model.setTitle("Newer e\u0301 draft");
    }
    pending.resolve({
      status: "saved",
      document: { title: submitted.normalize("NFC"), revision: 1 },
    });
    await saving;
    assert.equal(
      model.getSnapshot().title,
      changeDuringSave ? "Newer e\u0301 draft" : submitted.normalize("NFC"),
    );
    assert.equal(model.getSnapshot().canSave, changeDuringSave);
    assert.equal(model.getSnapshot().saved?.title, submitted.normalize("NFC"));
    model.dispose();
  }
});
