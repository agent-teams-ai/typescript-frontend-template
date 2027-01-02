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

interface EditorData {
  phase: EditorPhase;
  title: string;
  error: string;
  baseRevision: number;
  generation: number;
  closed: boolean;
}

function createCommands(
  data: EditorData,
  document: DocumentApi,
  refresh: () => EditorSnapshot,
  publish: () => void,
  view: { current: (token: number) => boolean; snapshot: () => ConfirmedDocument },
) {
  const { current, snapshot } = view;
  async function load() {
    if (data.closed || data.phase === "unknown") {
      return;
    }
    const token = ++data.generation;
    data.phase = "loading";
    data.error = "";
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
        data.phase = "read-error";
        data.error = "Unable to load the document.";
      } else {
        const value = snapshot();
        data.baseRevision = revision(value);
        data.title = value.status === "found" ? value.document.title : "";
        data.phase = "ready";
        data.error = "";
      }
      publish();
    } catch {
      if (current(token)) {
        data.phase = "read-error";
        data.error = "Unable to load the document.";
        publish();
      }
    }
  }

  async function save() {
    if (data.closed || !refresh().canSave) {
      return;
    }
    const token = ++data.generation;
    const submitted = data.title;
    const expectedRevision = data.baseRevision;
    data.phase = "saving";
    data.error = "";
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
        data.baseRevision = result.document.revision;
        if (data.title === submitted) {
          data.title = result.document.title;
        }
        data.phase = "ready";
      } else if (result.status === "invalid") {
        data.phase = "ready";
        data.error = data.title === submitted ? "Enter a valid document title." : "";
      } else if (result.status === "conflict") {
        data.phase = "conflict";
        data.error = "This document changed elsewhere. Review the latest version.";
      } else if (result.status === "refused") {
        if (result.reason === "write-in-progress") {
          data.phase = "busy";
          data.error = "Another save was in progress. Try again if needed.";
        } else {
          data.phase = "ready";
          data.error = "Document is unavailable. Try again when the active module is ready.";
        }
      } else {
        data.phase = "unknown";
        data.error =
          "The save result is unknown. The session must be reconciled before another save.";
      }
      publish();
    } catch {
      if (current(token)) {
        data.phase = "unknown";
        data.error =
          "The save result is unknown. The session must be reconciled before another save.";
        publish();
      }
    }
  }

  async function review() {
    if (data.closed || data.phase !== "conflict") {
      return;
    }
    const token = ++data.generation;
    data.phase = "reviewing";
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
        data.phase = "conflict";
        data.error = "Unable to load the latest version. Try again.";
      } else {
        data.phase = "review";
        data.error = "";
      }
      publish();
    } catch {
      if (current(token)) {
        data.phase = "conflict";
        data.error = "Unable to load the latest version. Try again.";
        publish();
      }
    }
  }
  const resolve = (keepDraft: boolean, reviewedRevision: number) => {
    if (data.closed || data.phase !== "review") {
      return;
    }
    const value = snapshot();
    if (value.status === "unloaded" || revision(value) !== reviewedRevision) {
      data.error = "This document changed again. Review the latest version before continuing.";
      publish();
      return;
    }
    data.baseRevision = revision(value);
    if (!keepDraft) {
      data.title = value.status === "found" ? value.document.title : "";
    }
    data.phase = "ready";
    data.error = "";
    publish();
  };
  return { load, save, review, resolve };
}

/** An editor owns only its draft and the revision on which it was based. */
export function createEditorModel(document: DocumentApi, view: ConfirmedDocumentView) {
  const data: EditorData = {
    phase: "loading",
    title: "",
    error: "",
    baseRevision: 0,
    generation: 0,
    closed: false,
  };
  let confirmed: ConfirmedDocument | undefined;
  let state = initialEditorSnapshot;
  const listeners = new Set<() => void>();
  const settleBusy = (value: ConfirmedDocument) => {
    if (
      data.phase === "busy" &&
      value.status === "found" &&
      data.title.trim() === value.document.title
    ) {
      data.baseRevision = value.document.revision;
      data.phase = "ready";
      data.error = "";
    }
  };
  const refresh = () => {
    if (data.closed) {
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
      phase: data.phase,
      title: data.title,
      saved,
      latest: data.phase === "review" ? saved : null,
      error: data.error,
      canSave:
        (data.phase === "ready" || data.phase === "busy") && data.title.trim() !== saved?.title,
    };
  };
  const publish = () => {
    if (data.closed) {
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
  const current = (token: number) => !data.closed && token === data.generation;
  const snapshot = () => view.getSnapshot();

  const { load, save, review, resolve } = createCommands(data, document, refresh, publish, {
    current,
    snapshot,
  });
  return {
    subscribe: (listener: () => void) => {
      if (!data.closed) {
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
      if (data.closed) {
        return;
      }
      data.closed = true;
      data.generation++;
      listeners.clear();
      stopWatch();
      void view.close().catch((cause: unknown) => {
        console.error("Document view cleanup failed", cause);
      });
    },
    setTitle: (next: string) => {
      if (
        !data.closed &&
        (data.phase === "ready" ||
          data.phase === "busy" ||
          data.phase === "saving" ||
          data.phase === "unknown")
      ) {
        data.title = next;
        if (data.phase === "busy") {
          data.phase = "ready";
        }
        if (data.phase !== "unknown") {
          data.error = "";
        }
        publish();
      }
    },
    save,
    review,
    retry: async () => {
      if (!data.closed && data.phase === "read-error") {
        await load();
      }
    },
    useLatest: (reviewedRevision: number) => {
      resolve(false, reviewedRevision);
    },
    keepEditing: (reviewedRevision: number) => {
      resolve(true, reviewedRevision);
    },
  };
}
