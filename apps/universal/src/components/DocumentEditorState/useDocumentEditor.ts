import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { DocumentApi } from "@starter/document-contracts";
import { createEditorModel, initialEditorSnapshot } from "./editorModel.ts";

type EditorModel = ReturnType<typeof createEditorModel>;
interface EditorSession {
  readonly document: DocumentApi;
  readonly model: EditorModel;
}

function noAction(): void {
  // No editor is active between committing a selection and its layout effect.
}
const noRequest = () => Promise.resolve();
const inactive: Omit<EditorModel, "load" | "dispose"> = {
  subscribe: () => noAction,
  getSnapshot: () => initialEditorSnapshot,
  getServerSnapshot: () => initialEditorSnapshot,
  setTitle: noAction,
  save: noRequest,
  retry: noRequest,
  review: noRequest,
  useLatest: noAction,
  keepEditing: noAction,
};

export function useDocumentEditor(document: DocumentApi | null) {
  const [session, setSession] = useState<EditorSession | null>(null);
  const model = session?.document === document ? session.model : inactive;
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getServerSnapshot);
  useLayoutEffect(() => {
    if (document === null) {
      return;
    }
    // Each setup owns fresh commands; Strict Mode cleanup never reopens old handles.
    const next = createEditorModel(document);
    setSession({ document, model: next });
    void next.load();
    return () => {
      next.dispose();
    };
  }, [document]);
  return {
    ...state,
    setTitle: model.setTitle,
    save: model.save,
    retry: model.retry,
    review: model.review,
    useLatest: model.useLatest,
    keepEditing: model.keepEditing,
  };
}
