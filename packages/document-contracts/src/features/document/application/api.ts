/** Application-owned values; no entity, query builder or framework crosses this boundary. */
export interface DocumentSnapshot {
  readonly title: string;
  readonly revision: number;
}

export interface RenameDocument {
  readonly title: string;
  /** Zero creates an absent document; positive values select an observed revision. */
  readonly expectedRevision: number;
}

export type ReadDocumentResult =
  | { readonly status: "empty" }
  | { readonly status: "found"; readonly document: DocumentSnapshot }
  | { readonly status: "unavailable" };

export type StoreRenameResult =
  | { readonly status: "saved"; readonly document: DocumentSnapshot }
  | { readonly status: "conflict"; readonly actualRevision: number }
  | { readonly status: "unavailable" };

/** One aggregate. The adapter atomically compares the revision and writes its successor. */
export interface DocumentStore {
  readonly load: () => Promise<ReadDocumentResult>;
  /**
   * Receives a normalized title and safe nonnegative revision. An unavailable
   * result or rejection does not prove the write has settled, and a later load
   * does not establish settlement. Recovery requires a stronger provider port.
   */
  readonly renameIfRevision: (command: RenameDocument) => Promise<StoreRenameResult>;
}

export type RenameDocumentResult =
  | StoreRenameResult
  | { readonly status: "invalid"; readonly field: "title" | "expectedRevision" };

/** A session may refuse a concurrent write or unavailable generation before provider entry. */
export type DocumentCommandResult =
  | RenameDocumentResult
  | { readonly status: "refused"; readonly reason: "write-in-progress" | "generation-unavailable" };

export interface DocumentApi {
  readonly read: () => Promise<ReadDocumentResult>;
  readonly rename: (command: RenameDocument) => Promise<DocumentCommandResult>;
}

/** The confirmed value belongs to one application session, not to an editor. */
export type ConfirmedDocument =
  | { readonly status: "unloaded" }
  | { readonly status: "empty" }
  | { readonly status: "found"; readonly document: DocumentSnapshot };

export interface ConfirmedDocumentView {
  readonly getSnapshot: () => ConfirmedDocument;
  readonly subscribe: (listener: () => void) => () => void;
  readonly close: () => Promise<void>;
}

export interface ConfirmedDocumentViews {
  readonly open: () => ConfirmedDocumentView;
}
