import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import type {
  DocumentApi,
  ReadDocumentResult,
  RenameDocumentResult,
} from "@starter/document-contracts";
import { useDocumentEditor } from "../src/components/DocumentEditorState/useDocumentEditor.ts";

type Editor = ReturnType<typeof useDocumentEditor>;

function controlledDocument() {
  const read = Promise.withResolvers<ReadDocumentResult>();
  const rename = Promise.withResolvers<RenameDocumentResult>();
  const api: DocumentApi = { read: () => read.promise, rename: () => rename.promise };
  return { api, read, rename };
}

/** Mounts the real hook and switches its document through an ordinary rerender. */
async function mountEditor(initial: DocumentApi) {
  const { window } = new JSDOM();
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(window.document.createElement("div"));
  let editor: Editor | undefined;
  function Probe({ document }: { readonly document: DocumentApi }) {
    editor = useDocumentEditor(document);
    return null;
  }
  const show = (document: DocumentApi) =>
    act(async () => {
      root.render(createElement(Probe, { document }));
    });
  await show(initial);
  return {
    show,
    current(): Editor {
      assert.ok(editor);
      return editor;
    },
    async close() {
      await act(async () => {
        root.unmount();
      });
      window.close();
    },
  };
}

void test("a late read of A does not reach B after the hook switches documents", async () => {
  const a = controlledDocument();
  const b = controlledDocument();
  const view = await mountEditor(a.api);
  try {
    await view.show(b.api);
    await act(async () => {
      a.read.resolve({ status: "found", document: { title: "A", revision: 4 } });
    });
    assert.equal(view.current().phase, "loading");
    assert.equal(view.current().title, "");
    await act(async () => {
      b.read.resolve({ status: "found", document: { title: "B", revision: 2 } });
    });
    assert.equal(view.current().phase, "ready");
    assert.deepEqual(view.current().saved, { title: "B", revision: 2 });
  } finally {
    await view.close();
  }
});

void test("a late save of A does not change or unlock B", async () => {
  const a = controlledDocument();
  const b = controlledDocument();
  a.read.resolve({ status: "found", document: { title: "A", revision: 4 } });
  b.read.resolve({ status: "found", document: { title: "B", revision: 2 } });
  const view = await mountEditor(a.api);
  try {
    await act(async () => {
      view.current().setTitle("A draft");
    });
    await act(async () => {
      void view.current().save();
    });
    assert.equal(view.current().phase, "saving");
    await view.show(b.api);
    await act(async () => {
      view.current().setTitle("B draft");
    });
    await act(async () => {
      void view.current().save();
    });
    await act(async () => {
      a.rename.resolve({ status: "saved", document: { title: "A draft", revision: 5 } });
    });
    assert.equal(view.current().phase, "saving");
    assert.equal(view.current().title, "B draft");
    assert.deepEqual(view.current().saved, { title: "B", revision: 2 });
    await act(async () => {
      b.rename.resolve({ status: "saved", document: { title: "B draft", revision: 3 } });
    });
    assert.equal(view.current().phase, "ready");
    assert.deepEqual(view.current().saved, { title: "B draft", revision: 3 });
  } finally {
    await view.close();
  }
});
