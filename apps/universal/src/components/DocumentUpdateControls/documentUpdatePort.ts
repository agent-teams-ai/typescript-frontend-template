/** Plain presentation contract; attempt IDs refer to the original request. */
export type DocumentUpdateRefusal =
  | "candidate-not-approved"
  | "original-in-progress"
  | "already-active"
  | "host-closed"
  | "authority-unavailable"
  | "replacement-disabled"
  | "update-refused";
export type DocumentPublication =
  | "not-requested"
  | "unknown"
  | "committed"
  | "rejected"
  | "refused";
export type DocumentOriginalDisposition = "reserved" | "interrupted" | "completed";
export type DocumentUpdateStart =
  | { readonly status: "started"; readonly attemptId: string }
  | { readonly status: "unknown"; readonly attemptId: string }
  | { readonly status: "refused"; readonly reason: DocumentUpdateRefusal };
export type DocumentUpdateObservation =
  | { readonly status: "unknown" }
  | {
      readonly status: "committed";
      readonly current: string;
      readonly outstandingHolds: number;
      readonly adoption:
        | { readonly status: "observed"; readonly generationId: string }
        | { readonly status: "not-observed" };
    }
  | { readonly status: "not-confirmed"; readonly publication: DocumentPublication }
  | { readonly status: "unavailable" };
export type DocumentUpdateRecovery =
  | {
      readonly status: "reconciled";
      readonly publication: DocumentPublication;
      readonly outstandingHolds: number;
      readonly current: string | undefined;
    }
  | { readonly status: "original"; readonly disposition: DocumentOriginalDisposition | undefined }
  | { readonly status: "unavailable" };
export interface DocumentUpdatePort {
  readonly mode: "enabled" | "disabled";
  readonly current: () => string;
  readonly start: (target: "update" | "rollback") => DocumentUpdateStart;
  readonly observe: () => Promise<DocumentUpdateObservation>;
  readonly reconcile: () => Promise<DocumentUpdateRecovery>;
  readonly retryCleanup: () => Promise<DocumentUpdateRecovery>;
}
