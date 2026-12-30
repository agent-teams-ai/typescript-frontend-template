/** A release failure retains the operation that can actually retry its cleanup. */
export class DocumentSessionCleanupError extends Error {
  readonly retryCleanup: () => Promise<void>;
  constructor(cause: unknown, retryCleanup: () => Promise<void>) {
    super("Document session cleanup is incomplete.", { cause });
    this.name = "DocumentSessionCleanupError";
    this.retryCleanup = retryCleanup;
  }
}

export interface DocumentSessionOwnerSnapshot {
  readonly status: "available" | "cleanup-required" | "recovering";
  /** Changes only after an explicitly retried cleanup succeeds. */
  readonly recoveryRevision: number;
}

/** The Host explicitly supplies its safe cleanup retry; it is never inferred. */
type Session = {
  readonly close: () => Promise<void>;
  readonly retryCleanup: () => Promise<void>;
};
type SafeErrorCode = "cleanup-incomplete" | "type-error" | "range-error" | "error" | "non-error";
export interface DocumentCleanupDiagnostic {
  readonly stage: "startup" | "close";
  readonly original: SafeErrorCode;
  readonly latest: SafeErrorCode;
  readonly retryAttempts: number;
}
type Debt = {
  readonly stage: DocumentCleanupDiagnostic["stage"];
  readonly original: unknown;
  latest: unknown;
  attempts: number;
  readonly retry: () => Promise<void>;
};
function safeError(error: unknown): SafeErrorCode {
  try {
    if (error instanceof DocumentSessionCleanupError) {
      return "cleanup-incomplete";
    }
    if (error instanceof TypeError) {
      return "type-error";
    }
    if (error instanceof RangeError) {
      return "range-error";
    }
    return error instanceof Error ? "error" : "non-error";
  } catch {
    return "non-error";
  }
}
function isCleanupError(error: unknown): error is DocumentSessionCleanupError {
  try {
    return error instanceof DocumentSessionCleanupError;
  } catch {
    return false;
  }
}
const initial: DocumentSessionOwnerSnapshot = Object.freeze({
  status: "available",
  recoveryRevision: 0,
});

/** One explicit app owner serializes mounts and retains failed cleanup across unmount. */
export function createDocumentSessionOwner<T extends Session>(open: () => Promise<T>) {
  let snapshot = initial;
  let debt: Debt | undefined;
  let retryFlight: Promise<boolean> | undefined;
  let tail: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  function publish(status: DocumentSessionOwnerSnapshot["status"], recovered = false) {
    snapshot = Object.freeze({
      status,
      recoveryRevision: snapshot.recoveryRevision + (recovered ? 1 : 0),
    });
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        console.error("Document owner observer failed.");
      }
    }
  }
  function retain(stage: Debt["stage"], error: unknown, fallback: () => Promise<void>) {
    const retry = isCleanupError(error) ? error.retryCleanup : fallback;
    debt = { stage, original: error, latest: error, attempts: 0, retry };
    publish("cleanup-required");
  }
  async function release(session: T): Promise<void> {
    try {
      await session.close();
    } catch (error) {
      retain("close", error, () => session.retryCleanup());
    }
  }
  function start(onReady: (session: T) => void, onFailure: (error: unknown) => void): () => void {
    let active = true;
    const isActive = () => active;
    const stopped = Promise.withResolvers<void>();
    const report = (error: unknown) => {
      if (isActive()) {
        try {
          onFailure(error);
        } catch {
          console.error("Document session failure observer failed.");
        }
      }
    };
    const run = async () => {
      if (!isActive()) {
        return;
      }
      if (debt !== undefined) {
        report(new Error("Previous document cleanup requires recovery."));
        return;
      }
      let session: T;
      try {
        session = await open();
      } catch (error) {
        if (isCleanupError(error)) {
          retain("startup", error, error.retryCleanup);
        }
        report(error);
        return;
      }
      try {
        if (isActive()) {
          onReady(session);
        }
        if (isActive()) {
          await stopped.promise;
        }
      } finally {
        await release(session);
      }
    };
    const next = tail.then(run);
    tail = next.catch(report);
    return () => {
      if (active) {
        active = false;
        stopped.resolve();
      }
    };
  }
  function retryCleanup(): Promise<boolean> {
    if (debt === undefined) {
      return Promise.resolve(true);
    }
    if (retryFlight !== undefined) {
      return retryFlight;
    }
    const current = debt;
    current.attempts++;
    const flight = Promise.withResolvers<boolean>();
    retryFlight = flight.promise;
    publish("recovering");
    void Promise.resolve()
      .then(() => current.retry())
      .then(
        () => {
          if (debt === current) {
            debt = undefined;
            publish("available", true);
          }
          retryFlight = undefined;
          flight.resolve(true);
          return null;
        },
        (error: unknown) => {
          current.latest = error;
          if (debt === current) {
            publish("cleanup-required");
          }
          retryFlight = undefined;
          flight.resolve(false);
          return null;
        },
      );
    return retryFlight;
  }
  return {
    start,
    retryCleanup,
    getSnapshot: () => snapshot,
    getServerSnapshot: () => initial,
    inspectCleanup(): DocumentCleanupDiagnostic | undefined {
      if (debt === undefined) {
        return undefined;
      }
      return Object.freeze({
        stage: debt.stage,
        original: safeError(debt.original),
        latest: safeError(debt.latest),
        retryAttempts: debt.attempts,
      });
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
