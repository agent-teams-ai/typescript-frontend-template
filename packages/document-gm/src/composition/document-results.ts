import type {
  DocumentSnapshot,
  DocumentCommandResult,
  ReadDocumentResult,
} from "@starter/document-contracts";
import { normalizeTitle } from "@starter/document";

class DocumentResultError extends Error {
  readonly code = "document.result.invalid";
}

function invalid(): never {
  throw new DocumentResultError("Invalid document result.");
}

/** Accept plain records from any realm. External transports must reject proxies. */
function record(value: unknown): object {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return invalid();
  }
  try {
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== null && Object.getPrototypeOf(prototype) !== null) {
      return invalid();
    }
    return value;
  } catch (error) {
    if (error instanceof DocumentResultError) {
      throw error;
    }
    throw new DocumentResultError("Invalid document result.", { cause: error });
  }
}

/** Read declared own data properties and discard all other provider fields. */
function field(value: object, key: string): unknown {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) {
      return invalid();
    }
    const result: unknown = descriptor.value;
    return result;
  } catch (error) {
    if (error instanceof DocumentResultError) {
      throw error;
    }
    throw new DocumentResultError("Invalid document result.", { cause: error });
  }
}

function revision(value: unknown, minimum: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
    return invalid();
  }
  return value;
}

function snapshot(value: unknown): DocumentSnapshot {
  const document = record(value);
  const title = field(document, "title");
  if (typeof title !== "string" || normalizeTitle(title) !== title) {
    return invalid();
  }
  return Object.freeze({ title, revision: revision(field(document, "revision"), 1) });
}

/** Validate, detach and freeze values before crossing the composition boundary. */
export function readResult(value: unknown): ReadDocumentResult {
  const result = record(value);
  switch (field(result, "status")) {
    case "found":
      return Object.freeze({ status: "found", document: snapshot(field(result, "document")) });
    case "empty":
      return Object.freeze({ status: "empty" });
    case "unavailable":
      return Object.freeze({ status: "unavailable" });
    default:
      return invalid();
  }
}

export function renameResult(value: unknown): DocumentCommandResult {
  const result = record(value);
  switch (field(result, "status")) {
    case "saved":
      return Object.freeze({ status: "saved", document: snapshot(field(result, "document")) });
    case "conflict":
      return Object.freeze({
        status: "conflict",
        actualRevision: revision(field(result, "actualRevision"), 0),
      });
    case "invalid": {
      const invalidField = field(result, "field");
      if (invalidField !== "title" && invalidField !== "expectedRevision") {
        return invalid();
      }
      return Object.freeze({ status: "invalid", field: invalidField });
    }
    case "unavailable":
      return Object.freeze({ status: "unavailable" });
    case "refused": {
      const reason = field(result, "reason");
      if (reason !== "write-in-progress" && reason !== "generation-unavailable") {
        return invalid();
      }
      return Object.freeze({ status: "refused", reason });
    }
    default:
      return invalid();
  }
}

export function operationResult(
  value: unknown,
):
  | { readonly kind: "read"; readonly result: ReadDocumentResult }
  | { readonly kind: "rename"; readonly result: DocumentCommandResult } {
  const operation = record(value);
  switch (field(operation, "kind")) {
    case "read":
      return Object.freeze({ kind: "read", result: readResult(field(operation, "result")) });
    case "rename":
      return Object.freeze({ kind: "rename", result: renameResult(field(operation, "result")) });
    default:
      return invalid();
  }
}
