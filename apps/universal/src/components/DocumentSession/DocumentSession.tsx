import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type {
  ConfirmedDocument,
  ConfirmedDocumentViews,
  DocumentApi,
} from "@starter/document-contracts";
import { useDocumentEditor } from "../DocumentEditorState/useDocumentEditor";

const empty: ConfirmedDocument = Object.freeze({ status: "unloaded" });
const inactiveView = { getSnapshot: () => empty, subscribe: () => () => {} };

function useConfirmedPreview(views: ConfirmedDocumentViews | null): ConfirmedDocument {
  const [session, setSession] = useState<{
    readonly views: ConfirmedDocumentViews;
    readonly getSnapshot: () => ConfirmedDocument;
    readonly subscribe: (listener: () => void) => () => void;
  } | null>(null);
  const view = session?.views === views ? session : inactiveView;
  const value = useSyncExternalStore(view.subscribe, view.getSnapshot, inactiveView.getSnapshot);
  useLayoutEffect(() => {
    if (!views) {
      return;
    }
    const opened = views.open();
    let active = true;
    setSession({
      views,
      getSnapshot: () => (active ? opened.getSnapshot() : empty),
      subscribe: (listener) => (active ? opened.subscribe(listener) : () => {}),
    });
    return () => {
      active = false;
      void opened.close().catch((cause: unknown) => {
        console.error("Document view cleanup failed", cause);
      });
    };
  }, [views]);
  return value;
}

const Context = createContext<
  (ReturnType<typeof useDocumentEditor> & { readonly confirmed: ConfirmedDocument }) | null
>(null);

interface DocumentSessionProps {
  /** Null keeps the shell inactive; a different document starts a new session. */
  readonly document: DocumentApi | null;
  readonly views: ConfirmedDocumentViews | null;
  readonly children: ReactNode;
}

export function DocumentSession({ document, views, children }: DocumentSessionProps) {
  const editor = useDocumentEditor(document, views);
  const confirmed = useConfirmedPreview(views);
  return <Context.Provider value={{ ...editor, confirmed }}>{children}</Context.Provider>;
}
export function useDocumentSession() {
  const value = useContext(Context);
  if (!value) {
    throw new Error("DocumentSession is missing");
  }
  return value;
}
