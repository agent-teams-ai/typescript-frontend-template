import type {
  DocumentUpdatePort,
  DocumentUpdateRecovery,
  DocumentUpdateRefusal,
} from "../src/components/DocumentUpdateControls/documentUpdatePort.ts";
import type {
  createDocumentBrowserUpdates,
  DocumentUpdateResult,
} from "./DocumentBrowserUpdates.ts";

function refusal(
  reason: Extract<DocumentUpdateResult, { status: "refused" }>["reason"],
): DocumentUpdateRefusal {
  switch (reason) {
    case "candidate-not-approved":
    case "original-in-progress":
    case "already-active":
    case "host-closed":
    case "authority-unavailable":
      return reason;
    case "closed":
      return "host-closed";
    case "invalid-request":
    case "attempt-payload-mismatch":
    case "attempt-capacity":
    case "candidate-capacity":
    case "retention-capacity":
    case "generation-reused":
    case "stale-intent":
    case "update-in-progress":
      return "update-refused";
  }
}

/** Projects the Host's retained identity and handle into plain presentation commands. */
export function createDocumentUpdatePort(
  host: ReturnType<typeof createDocumentBrowserUpdates>,
): DocumentUpdatePort {
  function capture() {
    const attemptId = host.attemptId();
    const handle = host.last();
    return { attemptId, handle: handle?.attemptId === attemptId ? handle : undefined };
  }
  function stillCurrent(captured: ReturnType<typeof capture>): boolean {
    return (
      captured.attemptId !== undefined &&
      host.attemptId() === captured.attemptId &&
      host.last() === captured.handle
    );
  }
  return {
    mode: "enabled",
    current: host.current,
    start(target) {
      const result = host.start(target);
      if (result.status === "refused") {
        return { status: "refused", reason: refusal(result.reason) };
      }
      if (result.status === "unknown") {
        return result;
      }
      return { status: "started", attemptId: result.handle.attemptId };
    },
    async observe() {
      const captured = capture();
      const { attemptId, handle } = captured;
      if (attemptId === undefined || handle === undefined) {
        return { status: "unavailable" };
      }
      const first = await handle.firstPublication;
      if (!stillCurrent(captured)) {
        return { status: "unavailable" };
      }
      if (first.status === "unknown") {
        return { status: "unknown" };
      }
      const result = await handle.completion;
      if (!stillCurrent(captured)) {
        return { status: "unavailable" };
      }
      const original = await host.original(attemptId);
      if (!stillCurrent(captured)) {
        return { status: "unavailable" };
      }
      if (
        result.publication.status === "committed" &&
        original.status === "known" &&
        original.receipt?.status === "committed"
      ) {
        return {
          status: "committed",
          current: host.current(),
          outstandingHolds: result.holds.length,
          adoption:
            result.adoption.status === "observed" &&
            result.adoption.generationId === result.candidate.generationId
              ? { status: "observed", generationId: result.adoption.generationId }
              : { status: "not-observed" },
        };
      }
      return { status: "not-confirmed", publication: result.publication.status };
    },
    async reconcile(): Promise<DocumentUpdateRecovery> {
      const captured = capture();
      const { attemptId, handle } = captured;
      if (attemptId === undefined) {
        return { status: "unavailable" };
      }
      if (handle === undefined) {
        const original = await host.original(attemptId);
        if (!stillCurrent(captured)) {
          return { status: "unavailable" };
        }
        return {
          status: "original",
          disposition: original.status === "known" ? original.disposition : undefined,
        };
      }
      const result = await handle.reconcile();
      if (!stillCurrent(captured)) {
        return { status: "unavailable" };
      }
      return {
        status: "reconciled",
        publication: result.publication.status,
        outstandingHolds: result.holds.length,
        current: result.publication.status === "committed" ? host.current() : undefined,
      };
    },
    async retryCleanup(): Promise<DocumentUpdateRecovery> {
      const captured = capture();
      if (captured.attemptId === undefined || captured.handle === undefined) {
        return { status: "unavailable" };
      }
      const result = await captured.handle.retryCleanup();
      if (!stillCurrent(captured)) {
        return { status: "unavailable" };
      }
      return {
        status: "reconciled",
        publication: result.publication.status,
        outstandingHolds: result.holds.length,
        current: undefined,
      };
    },
  };
}
