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
