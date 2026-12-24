import type {
  CandidateDescription,
  Head,
  PublicationReceipt,
  PublicationRequest,
  PublicationResult,
  UpdateAuthority,
} from "live-module-updates";

export function documentCandidate(generationId: string, revision = "1"): CandidateDescription {
  return {
    generationId,
    closureId: `starter/document/${generationId}`,
    contract: { id: "starter/document", revision },
    profile: "cooperative-operation-v1",
  };
}

function detached(request: PublicationRequest): PublicationRequest {
  return Object.freeze({
    ...request,
    expectedHead: Object.freeze({ ...request.expectedHead }),
    candidate: Object.freeze({
      ...request.candidate,
      contract: Object.freeze({ ...request.candidate.contract }),
    }),
  });
}

function binding(request: PublicationRequest): string {
  return JSON.stringify([
    request.domainId,
    request.attemptId,
    request.expectedHead.generationId,
    request.expectedHead.revision,
    request.basis,
    request.candidate.generationId,
    request.candidate.closureId,
    request.candidate.contract.id,
    request.candidate.contract.revision,
    request.candidate.profile,
  ]);
}

/** Finite TEST authority, following LMU's maintained ordinary-consumer laws. No durability claim. */
export function createLiveAuthority(domainId: string) {
  let head: Head = Object.freeze({ generationId: "A", revision: "head/0" });
  let basis = 0;
  let serial = 0;
  let closed = false;
  let held = false;
  let loseReply = false;
  const receipts = new Map<string, PublicationReceipt>();
  const pending = new Map<string, PublicationRequest>();
  const generations = new Set(["A"]);
  const assertOpen = () => {
    if (closed) {
      throw new Error("TEST authority is closed.");
    }
  };
  const commit = (request: PublicationRequest): PublicationReceipt => {
    const reason =
      request.domainId !== domainId
        ? "wrong-domain"
        : request.expectedHead.generationId !== head.generationId ||
            request.expectedHead.revision !== head.revision
          ? "stale-head"
          : request.basis !== String(basis)
            ? "stale-basis"
            : generations.has(request.candidate.generationId)
              ? "generation-reused"
              : undefined;
    const previousHead = head;
    const next = Object.freeze({
      generationId: request.candidate.generationId,
      revision: `head/${serial + 1}`,
    });
    const receipt: PublicationReceipt =
      reason === undefined
        ? Object.freeze({ status: "committed", request, previousHead, head: next })
        : Object.freeze({ status: "rejected", request, previousHead, reason });
    // Validation, canonical routing and the original receipt share one synchronous turn.
    if (receipt.status === "committed") {
      head = next;
      serial += 1;
      generations.add(head.generationId);
    }
    receipts.set(request.attemptId, receipt);
    pending.delete(request.attemptId);
    return receipt;
  };
  const authority: UpdateAuthority = {
    read: () => {
      assertOpen();
      return { domainId, head: { ...head }, basis: String(basis) };
    },
    publish: (input): PublicationResult => {
      assertOpen();
      const request = detached(input);
      const receipt = receipts.get(request.attemptId);
      if (receipt !== undefined) {
        return binding(receipt.request) === binding(request)
          ? receipt
          : { status: "refused", request, reason: "attempt-payload-mismatch" };
      }
      const waiting = pending.get(request.attemptId);
      if (waiting !== undefined) {
        return binding(waiting) === binding(request)
          ? { status: "unknown" }
          : { status: "refused", request, reason: "attempt-payload-mismatch" };
      }
      if (receipts.size + pending.size >= 16) {
        return { status: "refused", request, reason: "receipt-capacity" };
      }
      if (held) {
        pending.set(request.attemptId, request);
        return { status: "unknown" };
      }
      const result = commit(request);
      if (loseReply) {
        loseReply = false;
        return { status: "unknown" };
      }
      return result;
    },
    lookup: (request) => {
      assertOpen();
      const receipt = receipts.get(request.attemptId);
      return receipt !== undefined && binding(receipt.request) === binding(request)
        ? { status: "known", receipt }
        : { status: "unknown" };
    },
  };
  const releasePublication = () => {
    assertOpen();
    held = false;
    for (const request of pending.values()) {
      commit(request);
    }
  };
  return {
    authority,
    observeHead: () => {
      assertOpen();
      return { ...head };
    },
    invalidateBasis: () => {
      assertOpen();
      basis += 1;
    },
    holdPublication: () => {
      assertOpen();
      held = true;
    },
    loseAcknowledgement: () => {
      assertOpen();
      loseReply = true;
    },
    releasePublication,
    dispose: () => {
      if (!closed) {
        releasePublication();
        closed = true;
      }
    },
  };
}
