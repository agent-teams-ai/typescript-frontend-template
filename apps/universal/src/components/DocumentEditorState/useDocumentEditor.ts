import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { DocumentApi } from "@starter/document-contracts";
import { createEditorModel } from "./editorModel.ts";

export function useDocumentEditor(document: DocumentApi) {
  const model = useMemo(() => createEditorModel(document), [document]);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getServerSnapshot);
  useEffect(() => {
    void model.load();
    return () => {
      model.dispose();
    };
  }, [model]);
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
