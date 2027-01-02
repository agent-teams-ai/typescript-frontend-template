import { documentIdentity } from "@starter/document-gm-contracts";
import type { CandidateDescription } from "live-module-updates";

/** A build-selected Host may admit only its own origin, before acquiring storage. */
export function documentOriginAllowed(href: string, host: "web" | "desktop"): boolean {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  if (url.username !== "" || url.password !== "") {
    return false;
  }
  switch (host) {
    case "desktop":
      return url.protocol === "app:" && url.hostname === "local" && url.port === "";
    case "web":
      return (
        url.protocol === "https:" ||
        (url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"))
      );
    default:
      return false;
  }
}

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
  journalId: string | null = null,
) {
  const journalOwner = journalId ?? id;
  if (
    !/^[a-z][a-z0-9-]{0,62}$/u.test(id) ||
    !/^[a-z][a-z0-9-]{0,62}$/u.test(journalOwner) ||
    !["development", "preview", "stable"].includes(channel)
  ) {
    throw new TypeError("Invalid build-owned Document product identity.");
  }
  if (channel !== "development") {
    throw new DocumentLiveChannelDisabledError();
  }
  const initial = Object.freeze({
    generationId: "document-initial-v1",
    closureId: `${documentIdentity.productNamespace}/document/initial-v1`,
    contract: Object.freeze({ id: capability.id, revision: capability.revision }),
    profile: "cooperative-operation-v1" as const,
  });
  const updateClosure = `${documentIdentity.productNamespace}/document/update-v2`;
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

  // Existing products keep their original journal bytes. A fresh copy combines
  // its immutable namespace with the current product ID and channel.
  const journalKey = journalId === null ? id : `${journalOwner}/${id}`;
  const databaseKey = journalId === null ? id : `${journalOwner}-${id}`;
  return Object.freeze({
    databaseName: `document-${databaseKey}-${channel}`,
    domainId: `product/${journalKey}/${channel}/document`,
    incarnation: `product/${journalKey}/${channel}/v1`,
    initial,
    updateClosure,
    admitInitial,
    admitted,
  });
}
