import type { DocumentApi, DocumentSnapshot } from "@starter/document-contracts";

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
}

const initial: EditorSnapshot = {
  phase: "loading",
  title: "",
  saved: null,
  latest: null,
  error: "",
};

function acceptLatest(state: EditorSnapshot, keepDraft: boolean): EditorSnapshot {
  return {
    phase: "ready",
    title: keepDraft ? state.title : (state.latest?.title ?? ""),
    saved: state.latest,
    latest: null,
    error: "",
  };
}

/** One model belongs to one mounted application and one DocumentApi, never to the module. */
export function createEditorModel(document: DocumentApi) {
  let state = initial;
  let generation = 0;
  const listeners = new Set<() => void>();
  const publish = (next: EditorSnapshot) => {
    state = next;
    for (const listener of listeners) {
      listener();
    }
  };
  const current = (token: number) => token === generation;

  async function load() {
    const token = ++generation;
    publish({ ...initial });
    try {
      const result = await document.read();
      if (!current(token)) {
        return;
      }
      if (result.status === "unavailable") {
        publish({ ...initial, phase: "read-error", error: "Unable to load the document." });
      } else {
        const saved = result.status === "found" ? result.document : null;
        publish({ phase: "ready", title: saved?.title ?? "", saved, latest: null, error: "" });
      }
    } catch {
      if (current(token)) {
        publish({ ...initial, phase: "read-error", error: "Unable to load the document." });
      }
    }
  }

  async function save() {
    if (state.phase !== "ready" || state.title.trim() === state.saved?.title) {
      return;
    }
    const token = ++generation;
    const before = state;
    publish({ ...state, phase: "saving", error: "" });
    try {
      const result = await document.rename({
        title: before.title,
        expectedRevision: before.saved?.revision ?? 0,
      });
      if (!current(token)) {
        return;
      }
      if (result.status === "saved") {
        publish({
          phase: "ready",
          title: result.document.title,
          saved: result.document,
          latest: null,
          error: "",
        });
      } else if (result.status === "invalid") {
        publish({ ...before, error: "Enter a valid document title." });
      } else if (result.status === "conflict") {
        publish({
          ...before,
          phase: "conflict",
          error: "This document changed elsewhere. Review the latest version.",
        });
      } else {
        publish({
          ...before,
          phase: "unknown",
          error: "The save result is unknown. Check the latest version before retrying.",
        });
      }
    } catch {
      if (current(token)) {
        publish({
          ...before,
          phase: "unknown",
          error: "The save result is unknown. Check the latest version before retrying.",
        });
      }
    }
  }

  async function review() {
    if (state.phase !== "conflict" && state.phase !== "unknown") {
      return;
    }
    const token = ++generation;
    const before = state;
    publish({ ...state, phase: "reviewing" });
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
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => state,
    getServerSnapshot: () => initial,
    load,
    dispose: () => {
      generation++;
    },
    setTitle: (title: string) => {
      if (state.phase === "ready") {
        publish({ ...state, title, error: "" });
      }
    },
    save,
    review,
    retry: async () => {
      if (state.phase === "read-error") {
        await load();
      }
    },
    useLatest: () => {
      if (state.phase === "review") {
        publish(acceptLatest(state, false));
      }
    },
    keepEditing: () => {
      if (state.phase === "review") {
        publish(acceptLatest(state, true));
      }
    },
  };
}
