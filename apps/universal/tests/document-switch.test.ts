import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import type {
  DocumentApi,
  ConfirmedDocument,
  ConfirmedDocumentViews,
  ReadDocumentResult,
  RenameDocumentResult,
} from "@starter/document-contracts";
import { useDocumentEditor } from "../src/components/DocumentEditorState/useDocumentEditor.ts";

type Editor = ReturnType<typeof useDocumentEditor>;

function testSession(source: DocumentApi): {
  document: DocumentApi;
  views: ConfirmedDocumentViews;
} {
  let confirmed: ConfirmedDocument = { status: "unloaded" };
  const listeners = new Set<() => void>();
  const update = (next: ConfirmedDocument) => {
    if (
      confirmed.status === "found" &&
      (next.status === "empty" ||
        (next.status === "found" && next.document.revision < confirmed.document.revision))
    ) {
      return;
    }
    confirmed = next;
    for (const listener of listeners) {
      listener();
    }
  };
  return {
    document: {
      read: async () => {
        const result = await source.read();
        if (result.status !== "unavailable") {
          update(result);
        }
        return result;
      },
      rename: async (command) => {
        const result = await source.rename(command);
        if (result.status === "saved") {
          update({ status: "found", document: result.document });
        }
        return result;
      },
    },
    views: {
      open: () => ({
        getSnapshot: () => confirmed,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        close: async () => {},
      }),
    },
  };
}

function controlledDocument() {
  const read = Promise.withResolvers<ReadDocumentResult>();
  const rename = Promise.withResolvers<RenameDocumentResult>();
  const api: DocumentApi = { read: () => read.promise, rename: () => rename.promise };
  return { api, read, rename };
}

/** Mounts the real hook and switches its document through an ordinary rerender. */
async function mountEditor(initial: DocumentApi, strict = false) {
  const { window } = new JSDOM();
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(window.document.createElement("div"));
  const sessions = new WeakMap<DocumentApi, ReturnType<typeof testSession>>();
  let editor: Editor | undefined;
  function Probe({ document }: { readonly document: DocumentApi }) {
    let session = sessions.get(document);
    if (!session) {
      session = testSession(document);
      sessions.set(document, session);
    }
    editor = useDocumentEditor(session.document, session.views);
    return null;
  }
  const show = (document: DocumentApi) =>
    act(async () => {
      const probe = createElement(Probe, { document });
      root.render(strict ? createElement(StrictMode, null, probe) : probe);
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

void test("the mounted editor keeps edits made while a save is pending", async () => {
  const document = controlledDocument();
  document.read.resolve({ status: "empty" });
  const view = await mountEditor(document.api);
  try {
    await act(async () => {
      view.current().setTitle("Submitted");
    });
    await act(async () => {
      void view.current().save();
    });
    assert.equal(view.current().phase, "saving");
    await act(async () => {
      view.current().setTitle("Newer draft");
    });
    await act(async () => {
      document.rename.resolve({ status: "saved", document: { title: "Submitted", revision: 1 } });
    });
    assert.equal(view.current().title, "Newer draft");
    assert.equal(view.current().saved?.revision, 1);
    assert.equal(view.current().canSave, true);
  } finally {
    await view.close();
  }
});

void test("retained commands cannot dispatch after switching or unmounting", async () => {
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
  const view = await mountEditor(api);
  let closed = false;
  try {
    await act(async () => {
      view.current().setTitle("Queued on A");
    });
    const old = view.current();
    const b = controlledDocument();
    b.read.resolve({ status: "found", document: { title: "B", revision: 1 } });
    await view.show(b.api);
    const current = view.current();
    await act(async () => {
      old.setTitle("Stale edit");
      await old.save();
      await old.retry();
      await old.review();
      old.keepEditing(0);
      old.useLatest(0);
    });
    assert.equal(reads, 1);
    assert.equal(writes, 0);
    assert.equal(view.current(), current);
    await view.show(api);
    await act(async () => {
      view.current().setTitle("Queued before unmount");
    });
    const unmounted = view.current();
    await view.close();
    closed = true;
    unmounted.setTitle("Stale after unmount");
    await unmounted.save();
    await old.save();
    assert.equal(reads, 2);
    assert.equal(writes, 0);
  } finally {
    if (!closed) {
      await view.close();
    }
  }
});

void test("returning A to B to A creates fresh commands and rejects old completions", async () => {
  const oldWrite = Promise.withResolvers<RenameDocumentResult>();
  const returnedRead = Promise.withResolvers<ReadDocumentResult>();
  let reads = 0;
  let writes = 0;
  const a: DocumentApi = {
    read: async () => {
      reads++;
      return reads === 1
        ? { status: "found", document: { title: "A", revision: 1 } }
        : returnedRead.promise;
    },
    rename: async ({ title }) => {
      writes++;
      return writes === 1
        ? oldWrite.promise
        : { status: "saved", document: { title, revision: 6 } };
    },
  };
  const b = controlledDocument();
  b.read.resolve({ status: "found", document: { title: "B", revision: 2 } });
  const view = await mountEditor(a);
  try {
    await act(async () => {
      view.current().setTitle("Old A draft");
    });
    const old = view.current();
    await act(async () => {
      void old.save();
    });
    await view.show(b.api);
    await view.show(a);
    assert.notEqual(view.current().save, old.save);
    assert.equal(view.current().phase, "loading");
    await act(async () => {
      await old.save();
      old.setTitle("Stale A draft");
      returnedRead.resolve({ status: "found", document: { title: "Reconciled A", revision: 5 } });
    });
    await act(async () => {
      view.current().setTitle("New A draft");
    });
    await act(async () => {
      oldWrite.resolve({ status: "saved", document: { title: "Old A draft", revision: 2 } });
    });
    assert.equal(writes, 1);
    assert.equal(view.current().title, "New A draft");
    assert.deepEqual(view.current().saved, { title: "Reconciled A", revision: 5 });
    await act(async () => view.current().save());
    assert.equal(writes, 2);
    assert.deepEqual(view.current().saved, { title: "New A draft", revision: 6 });
  } finally {
    await view.close();
  }
});

void test("Strict Mode leaves a live editor and revokes retained commands on replacement", async () => {
  let reads = 0;
  let writes = 0;
  const api: DocumentApi = {
    read: async () => {
      reads++;
      return { status: "empty" };
    },
    rename: async ({ title }) => {
      writes++;
      return { status: "saved", document: { title, revision: writes } };
    },
  };
  const view = await mountEditor(api, true);
  try {
    assert.ok(reads >= 2, "development setup, cleanup, setup must run");
    assert.equal(view.current().phase, "ready");
    await act(async () => {
      view.current().setTitle("Live draft");
    });
    const old = view.current();
    await act(async () => {
      await old.save();
      await old.save();
    });
    assert.equal(writes, 1);
    const b = controlledDocument();
    b.read.resolve({ status: "empty" });
    await view.show(b.api);
    await view.show(api);
    assert.notEqual(view.current().save, old.save);
    await act(async () => {
      old.setTitle("Revoked");
      await old.save();
    });
    assert.equal(writes, 1);
    await act(async () => {
      view.current().setTitle("Fresh lifetime");
    });
    await act(async () => view.current().save());
    assert.equal(writes, 2);
    assert.equal(view.current().saved?.title, "Fresh lifetime");
  } finally {
    await view.close();
  }
});
