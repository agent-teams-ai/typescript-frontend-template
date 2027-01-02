import type { DocumentApi } from "@starter/document-contracts";
import type { InvocationRefusal, UpdateRuntime } from "live-module-updates";
import type { DocumentOperation, DocumentOperationResult } from "./live-document.js";
import { operationResult } from "./document-results.js";

export type LiveDocumentFailure =
  | { readonly kind: "refused"; readonly reason: InvocationRefusal; readonly cause?: unknown }
  | { readonly kind: "failed"; readonly generationId: string; readonly cause: unknown }
  | {
      readonly kind: "protocol";
      readonly expected: DocumentOperation["kind"];
      readonly received: DocumentOperationResult["kind"];
    };

/** A failed invocation may have changed storage; callers must reconcile before retrying. */
export class LiveDocumentError extends Error {
  readonly code = "document.live.invocation";
  readonly failure: LiveDocumentFailure;

  constructor(failure: LiveDocumentFailure) {
    super(`Document live invocation ${failure.kind}.`, {
      cause: "cause" in failure ? failure.cause : undefined,
    });
    this.name = "LiveDocumentError";
    this.failure = Object.freeze({ ...failure });
  }
}

type Runtime = Pick<UpdateRuntime<readonly [DocumentOperation], DocumentOperationResult>, "invoke">;

/** Retain one facade while the supplied LMU runtime selects generations. */
export function createLiveDocumentFacade(runtime: Runtime): DocumentApi {
  const invoke = async (operation: DocumentOperation): Promise<DocumentOperationResult> => {
    const outcome = await runtime.invoke(operation);
    if (outcome.status === "refused") {
      throw new LiveDocumentError(
        outcome.reason === "authority-unavailable"
          ? { kind: "refused", reason: outcome.reason, cause: outcome.cause }
          : { kind: "refused", reason: outcome.reason },
      );
    }
    if (outcome.status === "failed") {
      throw new LiveDocumentError({
        kind: "failed",
        generationId: outcome.generationId,
        cause: outcome.cause,
      });
    }
    return operationResult(outcome.value);
  };
  return {
    read: async () => {
      const result = await invoke(Object.freeze({ kind: "read" }));
      if (result.kind !== "read") {
        throw new LiveDocumentError({ kind: "protocol", expected: "read", received: result.kind });
      }
      return result.result;
    },
    rename: async (command) => {
      const captured = Object.freeze({
        kind: "rename",
        command: Object.freeze({
          title: command.title,
          expectedRevision: command.expectedRevision,
        }),
      } as const);
      const result = await invoke(captured);
      if (result.kind !== "rename") {
        throw new LiveDocumentError({
          kind: "protocol",
          expected: "rename",
          received: result.kind,
        });
      }
      return result.result;
    },
  };
}
