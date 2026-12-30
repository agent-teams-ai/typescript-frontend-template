import assert from "node:assert/strict";
import test from "node:test";
import { delivered } from "@get-modular/observation/testing";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { createDocumentComposition } from "@starter/document-gm";
import { createEditorModel } from "../src/components/DocumentEditorState/editorModel.ts";

void test("two editor views observe one owner, preserve their draft and reopen", async () => {
  const composition = await createDocumentComposition(createMemoryDocumentStore());
  const first = createEditorModel(composition.document, composition.views.open());
  const second = createEditorModel(composition.document, composition.views.open());
  try {
    await Promise.all([first.load(), second.load()]);
    assert.equal(second.getSnapshot(), second.getSnapshot());
    second.setTitle("Second draft");
    first.setTitle("First saved");
    await first.save();
    await delivered();
    assert.equal(second.getSnapshot().title, "Second draft");
    assert.deepEqual(second.getSnapshot().saved, { title: "First saved", revision: 1 });
    await second.save();
    assert.equal(second.getSnapshot().phase, "conflict");
    await second.review();
    assert.equal(second.getSnapshot().latest?.title, "First saved");
    second.keepEditing(second.getSnapshot().latest?.revision ?? 0);
    await second.save();
    assert.deepEqual(second.getSnapshot().saved, { title: "Second draft", revision: 2 });
    first.dispose();
    const reopened = createEditorModel(composition.document, composition.views.open());
    try {
      await reopened.load();
      assert.equal(reopened.getSnapshot().title, "Second draft");
      reopened.setTitle("Reopened");
      await reopened.save();
      assert.equal(reopened.getSnapshot().saved?.revision, 3);
    } finally {
      reopened.dispose();
    }
  } finally {
    first.dispose();
    second.dispose();
    await composition.close();
  }
});

for (const choice of ["useLatest", "keepEditing"] as const) {
  void test(`${choice} refuses a changed snapshot before its watch delivery`, async () => {
    const composition = await createDocumentComposition(createMemoryDocumentStore());
    const editor = createEditorModel(composition.document, composition.views.open());
    try {
      await editor.load();
      editor.setTitle("My draft");
      await composition.document.rename({ title: "First", expectedRevision: 0 });
      await editor.save();
      assert.equal(editor.getSnapshot().phase, "conflict");
      await editor.review();
      const displayed = editor.getSnapshot();
      assert.deepEqual(displayed.latest, { title: "First", revision: 1 });
      await composition.document.rename({ title: "Unseen", expectedRevision: 1 });
      // Do not drain observation delivery or re-read the model before the click.
      editor[choice](displayed.latest?.revision ?? 0);
      assert.equal(editor.getSnapshot().phase, "review");
      assert.equal(editor.getSnapshot().title, "My draft");
      assert.deepEqual(editor.getSnapshot().latest, { title: "Unseen", revision: 2 });
      assert.match(editor.getSnapshot().error, /changed again/u);
      await editor.save();
      assert.deepEqual(await composition.document.read(), {
        status: "found",
        document: { title: "Unseen", revision: 2 },
      });
      editor[choice](2);
      assert.equal(editor.getSnapshot().phase, "ready");
      if (choice === "useLatest") {
        assert.equal(editor.getSnapshot().title, "Unseen");
      } else {
        assert.equal(editor.getSnapshot().title, "My draft");
        await editor.save();
        assert.deepEqual(await composition.document.read(), {
          status: "found",
          document: { title: "My draft", revision: 3 },
        });
      }
    } finally {
      editor.dispose();
      await composition.close();
    }
  });
}

for (const outcome of ["saved", "unavailable", "throw"] as const) {
  void test(`a second view is refused before provider entry while the first write is ${outcome}`, async () => {
    const held = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<void>();
    const store = createMemoryDocumentStore();
    let writes = 0;
    const composition = await createDocumentComposition({
      ...store,
      renameIfRevision: async (command) => {
        writes++;
        entered.resolve();
        await held.promise;
        if (outcome === "throw") {
          throw new Error("The provider reply was lost");
        }
        return outcome === "saved" ? store.renameIfRevision(command) : { status: "unavailable" };
      },
    });
    const first = createEditorModel(composition.document, composition.views.open());
    const second = createEditorModel(composition.document, composition.views.open());
    try {
      await Promise.all([first.load(), second.load()]);
      first.setTitle("First draft");
      second.setTitle("Second draft");
      const pending = first.save();
      await entered.promise;
      await second.save();
      assert.equal(writes, 1);
      assert.equal(second.getSnapshot().phase, "busy");
      assert.equal(second.getSnapshot().title, "Second draft");
      assert.match(second.getSnapshot().error, /Another save was in progress/u);
      assert.equal(second.getSnapshot().canSave, true);
      assert.deepEqual(await composition.document.rename({ title: "Third", expectedRevision: 0 }), {
        status: "refused",
        reason: "write-in-progress",
      });
      assert.equal(writes, 1);
      held.resolve();
      await pending;
      if (outcome === "saved") {
        assert.equal(first.getSnapshot().phase, "ready");
        await second.save();
        assert.equal(writes, 2);
        assert.equal(second.getSnapshot().phase, "conflict");
        assert.equal(second.getSnapshot().title, "Second draft");
      } else {
        assert.equal(first.getSnapshot().phase, "unknown");
        await composition.document.read();
        await second.save();
        assert.equal(writes, 1);
        assert.equal(second.getSnapshot().phase, "unknown");
        assert.equal(second.getSnapshot().title, "Second draft");
      }
    } finally {
      held.resolve();
      first.dispose();
      second.dispose();
      await composition.close();
    }
  });
}

void test("matching confirmed drafts clear a refused save and base the next edit on that revision", async () => {
  const held = Promise.withResolvers<void>();
  const entered = Promise.withResolvers<void>();
  const store = createMemoryDocumentStore();
  const composition = await createDocumentComposition({
    ...store,
    renameIfRevision: async (command) => {
      entered.resolve();
      await held.promise;
      return store.renameIfRevision(command);
    },
  });
  const first = createEditorModel(composition.document, composition.views.open());
  const second = createEditorModel(composition.document, composition.views.open());
  try {
    await Promise.all([first.load(), second.load()]);
    first.setTitle("Same draft");
    second.setTitle("Same draft");
    const pending = first.save();
    await entered.promise;
    await second.save();
    assert.equal(second.getSnapshot().phase, "busy");
    held.resolve();
    await pending;
    await delivered();
    assert.equal(second.getSnapshot().phase, "ready");
    assert.equal(second.getSnapshot().error, "");
    assert.equal(second.getSnapshot().canSave, false);
    second.setTitle("Next edit");
    await second.save();
    assert.deepEqual(second.getSnapshot().saved, { title: "Next edit", revision: 2 });
  } finally {
    held.resolve();
    first.dispose();
    second.dispose();
    await composition.close();
  }
});
