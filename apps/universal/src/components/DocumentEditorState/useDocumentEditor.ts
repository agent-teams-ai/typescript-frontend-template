import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { ConfirmedDocumentViews, DocumentApi } from "@starter/document-contracts";
import { createEditorModel, initialEditorSnapshot } from "./editorModel.ts";

type EditorModel = ReturnType<typeof createEditorModel>;
interface EditorSession {
  readonly document: DocumentApi;
  readonly views: ConfirmedDocumentViews;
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

export function useDocumentEditor(
  document: DocumentApi | null,
  views: ConfirmedDocumentViews | null,
) {
  const [session, setSession] = useState<EditorSession | null>(null);
  const model =
    session?.document === document && session.views === views ? session.model : inactive;
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getServerSnapshot);
  useLayoutEffect(() => {
    if (document === null || views === null) {
      return;
    }
    // Each setup owns fresh commands; Strict Mode cleanup never reopens old handles.
    const opened = views.open();
    let next: EditorModel;
    try {
      next = createEditorModel(document, opened);
    } catch (error) {
      void opened.close().catch((cause: unknown) => {
        console.error("Document view cleanup failed", cause);
      });
      throw error;
    }
    setSession({ document, views, model: next });
    void next.load();
    return () => {
      next.dispose();
    };
  }, [document, views]);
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
