import { createContext, useContext, useState, type ReactNode } from "react";
import { createDocument } from "@starter/document";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { useDocumentEditor } from "../DocumentEditorState/useDocumentEditor";

const Context = createContext<ReturnType<typeof useDocumentEditor> | null>(null);
export function DocumentSession({ children }: { readonly children: ReactNode }) {
  const [document] = useState(() => createDocument(createMemoryDocumentStore()));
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
