import type {
  ConfirmedDocument,
  ConfirmedDocumentView,
  DocumentApi,
  DocumentSnapshot,
} from "@starter/document-contracts";

export type EditorPhase =
  | "loading"
  | "ready"
  | "busy"
  | "read-error"
  | "saving"
  | "conflict"
  | "unknown"
  | "reviewing"
  | "review";
export interface EditorSnapshot {
  readonly phase: EditorPhase;
  readonly title: string;
  readonly saved: DocumentSnapshot | null;
  readonly latest: DocumentSnapshot | null;
  readonly error: string;
  readonly canSave: boolean;
}

export const initialEditorSnapshot: EditorSnapshot = {
  phase: "loading",
  title: "",
  saved: null,
  latest: null,
  error: "",
  canSave: false,
};

const revision = (value: ConfirmedDocument) =>
  value.status === "found" ? value.document.revision : 0;

/** An editor owns only its draft and the revision on which it was based. */
export function createEditorModel(document: DocumentApi, view: ConfirmedDocumentView) {
  let phase: EditorPhase = "loading";
  let title = "";
  let error = "";
  let baseRevision = 0;
  let generation = 0;
  let closed = false;
  let confirmed: ConfirmedDocument | undefined;
  let state = initialEditorSnapshot;
  const listeners = new Set<() => void>();
  const settleBusy = (value: ConfirmedDocument) => {
    if (phase === "busy" && value.status === "found" && title.trim() === value.document.title) {
      baseRevision = value.document.revision;
      phase = "ready";
      error = "";
    }
  };
  const refresh = () => {
    if (closed) {
      return state;
    }
    const next = view.getSnapshot();
    if (confirmed !== next) {
      settleBusy(next);
      confirmed = next;
      state = project(next);
    }
    return state;
  };
  const project = (value: ConfirmedDocument): EditorSnapshot => {
    const saved = value.status === "found" ? value.document : null;
    return {
      phase,
      title,
      saved,
      latest: phase === "review" ? saved : null,
      error,
      canSave: (phase === "ready" || phase === "busy") && title.trim() !== saved?.title,
    };
  };
  const publish = () => {
    if (closed) {
      return;
    }
    confirmed = view.getSnapshot();
    settleBusy(confirmed);
    state = project(confirmed);
    for (const listener of listeners) {
      listener();
    }
  };
  const stopWatch = view.subscribe(publish);
  const current = (token: number) => !closed && token === generation;
  const snapshot = () => view.getSnapshot();

  async function load() {
    if (closed || phase === "unknown") {
      return;
    }
    const token = ++generation;
    phase = "loading";
    error = "";
    publish();
    if (!current(token)) {
      return;
    }
    try {
      const result = await document.read();
      if (!current(token)) {
        return;
      }
      if (result.status === "unavailable") {
        phase = "read-error";
        error = "Unable to load the document.";
      } else {
        const value = snapshot();
        baseRevision = revision(value);
        title = value.status === "found" ? value.document.title : "";
        phase = "ready";
        error = "";
      }
      publish();
    } catch {
      if (current(token)) {
        phase = "read-error";
        error = "Unable to load the document.";
        publish();
      }
    }
  }

  async function save() {
    if (closed || !refresh().canSave) {
      return;
    }
    const token = ++generation;
    const submitted = title;
    const expectedRevision = baseRevision;
    phase = "saving";
    error = "";
    publish();
    if (!current(token)) {
      return;
    }
    try {
      const result = await document.rename({ title: submitted, expectedRevision });
      if (!current(token)) {
        return;
      }
      if (result.status === "saved") {
        baseRevision = result.document.revision;
        if (title === submitted) {
          title = result.document.title;
        }
        phase = "ready";
      } else if (result.status === "invalid") {
        phase = "ready";
        error = title === submitted ? "Enter a valid document title." : "";
      } else if (result.status === "conflict") {
        phase = "conflict";
        error = "This document changed elsewhere. Review the latest version.";
      } else if (result.status === "refused") {
        phase = "busy";
        error = "Another save was in progress. Try again if needed.";
      } else {
        phase = "unknown";
        error = "The save result is unknown. The session must be reconciled before another save.";
      }
      publish();
    } catch {
      if (current(token)) {
        phase = "unknown";
        error = "The save result is unknown. The session must be reconciled before another save.";
        publish();
      }
    }
  }

  async function review() {
    if (closed || phase !== "conflict") {
      return;
    }
    const token = ++generation;
    phase = "reviewing";
    publish();
    if (!current(token)) {
      return;
    }
    try {
      const result = await document.read();
      if (!current(token)) {
        return;
      }
      if (result.status === "unavailable") {
        phase = "conflict";
        error = "Unable to load the latest version. Try again.";
      } else {
        phase = "review";
        error = "";
      }
      publish();
    } catch {
      if (current(token)) {
        phase = "conflict";
        error = "Unable to load the latest version. Try again.";
        publish();
      }
    }
  }
  const resolve = (keepDraft: boolean, reviewedRevision: number) => {
    if (closed || phase !== "review") {
      return;
    }
    const value = snapshot();
    if (value.status === "unloaded" || revision(value) !== reviewedRevision) {
      error = "This document changed again. Review the latest version before continuing.";
      publish();
      return;
    }
    baseRevision = revision(value);
    if (!keepDraft) {
      title = value.status === "found" ? value.document.title : "";
    }
    phase = "ready";
    error = "";
    publish();
  };
  return {
    subscribe: (listener: () => void) => {
      if (!closed) {
        listeners.add(listener);
      }
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: refresh,
    getServerSnapshot: () => initialEditorSnapshot,
    load,
    dispose: () => {
      if (closed) {
        return;
      }
      closed = true;
      generation++;
      listeners.clear();
      stopWatch();
      void view.close().catch((cause: unknown) => {
        console.error("Document view cleanup failed", cause);
      });
    },
    setTitle: (next: string) => {
      if (
        !closed &&
        (phase === "ready" || phase === "busy" || phase === "saving" || phase === "unknown")
      ) {
        title = next;
        if (phase === "busy") {
          phase = "ready";
        }
        if (phase !== "unknown") {
          error = "";
        }
        publish();
      }
    },
    save,
    review,
    retry: async () => {
      if (!closed && phase === "read-error") {
        await load();
      }
    },
    useLatest: (reviewedRevision: number) => resolve(false, reviewedRevision),
    keepEditing: (reviewedRevision: number) => resolve(true, reviewedRevision),
  };
}
