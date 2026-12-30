import type { CandidateDescription } from "live-module-updates";

function cooperativeProfile(value: unknown): boolean {
  return value === "cooperative-operation-v1";
}
function generated(generationId: string): boolean {
  return /^generation\/[a-zA-Z0-9/_-]+$/u.test(generationId);
}

/** Experimental live updates are restricted until durable recovery is qualified. */
export class DocumentLiveChannelDisabledError extends Error {
  readonly code: string = "document.live-channel-disabled";
  constructor() {
    super("Experimental Document live mode requires the development channel.");
    this.name = "DocumentLiveChannelDisabledError";
  }
}

/** Product-owned, deterministic identity; the caller must preserve it across upgrades. */
export function createDocumentProductPolicy(
  id: string,
  channel: string,
  capability: { readonly id: string; readonly revision: string },
) {
  if (
    !/^[a-z][a-z0-9-]{0,62}$/u.test(id) ||
    !["development", "preview", "stable"].includes(channel)
  ) {
    throw new TypeError("Invalid build-owned Document product identity.");
  }
  if (channel !== "development") {
    throw new DocumentLiveChannelDisabledError();
  }
  const initial = Object.freeze({
    generationId: "document-initial-v1",
    closureId: "product/document/initial-v1",
    contract: Object.freeze({ id: capability.id, revision: capability.revision }),
    profile: "cooperative-operation-v1" as const,
  });
  const updateClosure = "product/document/update-v2";
  const matchesContract = (candidate: CandidateDescription): boolean =>
    cooperativeProfile(candidate.profile) &&
    candidate.contract.id === initial.contract.id &&
    candidate.contract.revision === initial.contract.revision;
  const admitInitial = (candidate: CandidateDescription): boolean =>
    matchesContract(candidate) &&
    candidate.generationId === initial.generationId &&
    candidate.closureId === initial.closureId;
  const admitted = (candidate: CandidateDescription): boolean =>
    matchesContract(candidate) &&
    ((candidate.closureId === initial.closureId &&
      (candidate.generationId === initial.generationId || generated(candidate.generationId))) ||
      (candidate.closureId === updateClosure && generated(candidate.generationId)));

  return Object.freeze({
    databaseName: `document-${id}-${channel}`,
    domainId: `product/${id}/${channel}/document`,
    incarnation: `product/${id}/${channel}/v1`,
    initial,
    updateClosure,
    admitInitial,
    admitted,
  });
}
