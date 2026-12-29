import { createContext, useContext, type ReactNode } from "react";
import type { DocumentApi } from "@starter/document-contracts";
import { useDocumentEditor } from "../DocumentEditorState/useDocumentEditor";

const Context = createContext<ReturnType<typeof useDocumentEditor> | null>(null);

interface DocumentSessionProps {
  /** Null keeps the shell inactive; a different document starts a new session. */
  readonly document: DocumentApi | null;
  readonly children: ReactNode;
}

export function DocumentSession({ document, children }: DocumentSessionProps) {
  const editor = useDocumentEditor(document);
  return <Context.Provider value={editor}>{children}</Context.Provider>;
}
export function useDocumentSession() {
  const value = useContext(Context);
  if (!value) {
    throw new Error("DocumentSession is missing");
  }
  return value;
}
