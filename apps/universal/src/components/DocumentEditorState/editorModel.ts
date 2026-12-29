import type {
  DocumentApi,
  DocumentSnapshot,
  RenameDocumentResult,
} from "@starter/document-contracts";

export type EditorPhase =
  | "loading"
  | "ready"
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

type EditorState = Omit<EditorSnapshot, "canSave">;

const readErrorState: EditorState = {
  ...initialEditorSnapshot,
  phase: "read-error",
  error: "Unable to load the document.",
};

function acceptLatest(state: EditorSnapshot, keepDraft: boolean): EditorState {
  return {
    phase: "ready",
    title: keepDraft ? state.title : (state.latest?.title ?? ""),
    saved: state.latest,
    latest: null,
    error: "",
  };
}

function unknownSaveState(before: EditorState): EditorState {
  return {
    ...before,
    phase: "unknown",
    error: "The save result is unknown. Check the latest version before retrying.",
  };
}

function saveResultState(
  before: EditorState,
  draft: string,
  result: RenameDocumentResult,
): EditorState {
  if (result.status === "saved") {
    return {
      phase: "ready",
      title: draft === before.title ? result.document.title : draft,
      saved: result.document,
      latest: null,
      error: "",
    };
  }
  if (result.status === "invalid") {
    return {
      ...before,
      title: draft,
      error: draft === before.title ? "Enter a valid document title." : "",
    };
  }
  if (result.status === "conflict") {
    return {
      ...before,
      title: draft,
      phase: "conflict",
      error: "This document changed elsewhere. Review the latest version.",
    };
  }
  return unknownSaveState({ ...before, title: draft });
}

/** One model belongs to one mounted application and one DocumentApi, never to the module. */
export function createEditorModel(document: DocumentApi) {
  let state = initialEditorSnapshot;
  let generation = 0;
  let closed = false;
  const listeners = new Set<() => void>();
  const publish = (next: EditorState) => {
    if (closed) {
      return;
    }
    state = {
      ...next,
      canSave: next.phase === "ready" && next.title.trim() !== next.saved?.title,
    };
    for (const listener of listeners) {
      listener();
    }
  };
  const current = (token: number) => !closed && token === generation;

  async function load() {
    if (closed) {
      return;
    }
    const token = ++generation;
    publish({ ...initialEditorSnapshot });
    if (!current(token)) {
      return;
    }
    try {
      const result = await document.read();
      if (!current(token)) {
        return;
      }
      if (result.status === "unavailable") {
        publish(readErrorState);
      } else {
        const saved = result.status === "found" ? result.document : null;
        publish({ phase: "ready", title: saved?.title ?? "", saved, latest: null, error: "" });
      }
    } catch {
      if (current(token)) {
        publish(readErrorState);
      }
    }
  }

  async function save() {
    if (closed || !state.canSave) {
      return;
    }
    const token = ++generation;
    const before = state;
    publish({ ...state, phase: "saving", error: "" });
    if (!current(token)) {
      return;
    }
    try {
      const result = await document.rename({
        title: before.title,
        expectedRevision: before.saved?.revision ?? 0,
      });
      if (!current(token)) {
        return;
      }
      publish(saveResultState(before, state.title, result));
    } catch {
      if (current(token)) {
        publish(unknownSaveState({ ...before, title: state.title }));
      }
    }
  }

  async function review() {
    if (closed || (state.phase !== "conflict" && state.phase !== "unknown")) {
      return;
    }
    const token = ++generation;
    const before = state;
    publish({ ...state, phase: "reviewing" });
    if (!current(token)) {
      return;
    }
    try {
      const result = await document.read();
      if (!current(token)) {
        return;
      }
      if (result.status === "unavailable") {
        publish({ ...before, error: "Unable to load the latest version. Try again." });
      } else {
        publish({
          ...before,
          phase: "review",
          latest: result.status === "found" ? result.document : null,
          error: "",
        });
      }
    } catch {
      if (current(token)) {
        publish({ ...before, error: "Unable to load the latest version. Try again." });
      }
    }
  }

  return {
    subscribe: (listener: () => void) => {
      if (!closed) {
        listeners.add(listener);
      }
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => state,
    getServerSnapshot: () => initialEditorSnapshot,
    load,
    dispose: () => {
      closed = true;
      generation++;
      listeners.clear();
    },
    setTitle: (title: string) => {
      if (!closed && (state.phase === "ready" || state.phase === "saving")) {
        publish({ ...state, title, error: "" });
      }
    },
    save,
    review,
    retry: async () => {
      if (!closed && state.phase === "read-error") {
        await load();
      }
    },
    useLatest: () => {
      if (!closed && state.phase === "review") {
        publish(acceptLatest(state, false));
      }
    },
    keepEditing: () => {
      if (!closed && state.phase === "review") {
        publish(acceptLatest(state, true));
      }
    },
  };
}
