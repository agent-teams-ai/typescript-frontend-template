import { createMemoryDocumentStore } from "@starter/document/memory";
import { documentEntry } from "@starter/document-gm";
import { DocumentCapability } from "@starter/document-gm-contracts";
import { createDocumentPreparation } from "@starter/document-gm/live";
import { createUpdateRuntime, type UpdateRuntime } from "live-module-updates";
import type { RenameDocument, RenameDocumentResult } from "@starter/document-contracts";
import { createLiveAuthority, documentCandidate } from "../fixtures/live-authority.ts";

const native = createLiveAuthority("installed-live-document");
const store = createMemoryDocumentStore();
const preparation = createDocumentPreparation(store, (candidate) => {
  if (!["A", "B"].includes(candidate.generationId)) {
    throw new Error("Unknown installed Document generation.");
  }
  return documentEntry;
});
const candidate = documentCandidate("A");
const initial = preparation.open({
  domainId: "installed-live-document",
  request: { attemptId: "initial", candidate },
  baseline: native.authority.read(),
});
let runtime: UpdateRuntime<readonly [RenameDocument], RenameDocumentResult> | undefined;
await using lifetime = {
  [Symbol.asyncDispose]: async () => {
    const closed = runtime === undefined ? await initial.close() : await runtime.close();
    if (!closed.complete || (runtime !== undefined && !runtime.inspect().ownershipReleased)) {
      throw new Error("Installed live Document still owns resources.", { cause: closed });
    }
    native.dispose();
  },
};
void lifetime;
const prepared = await initial.prepare();
runtime = createUpdateRuntime({
  domainId: "installed-live-document",
  authority: native.authority,
  initial: { candidate, invoke: prepared.invoke, release: initial.close },
  compatibility: {
    check: ({ candidate: next }) =>
      next.contract.id === DocumentCapability.id &&
      next.contract.revision === String(DocumentCapability.revision)
        ? { status: "compatible" }
        : { status: "refused", reason: "unsupported-document-contract" },
  },
  preparation,
  limits: { maxAttempts: 2, maxCandidates: 1, maxRetainedPredecessors: 1, maxActiveWork: 2 },
});
const first = await runtime.invoke({ title: "Installed A", expectedRevision: 0 });
if (first.status !== "returned" || first.generationId !== "A" || first.value.status !== "saved") {
  throw new Error("Installed live Document A failed.", { cause: first });
}
const update = runtime.startUpdate({
  attemptId: "installed-b",
  candidate: documentCandidate("B"),
});
if (update.status === "refused" || (await update.handle.firstPublication).status !== "committed") {
  throw new Error("Installed Document replacement was refused.");
}
const next = await runtime.invoke({ title: "Installed B", expectedRevision: 1 });
if (
  next.status !== "returned" ||
  next.generationId !== "B" ||
  next.value.status !== "saved" ||
  next.value.document.revision !== 2
) {
  throw new Error("Installed replacement lost the Host-owned Document state.", { cause: next });
}
if ((await update.handle.completion).publication.status !== "committed") {
  throw new Error("Installed Document retirement did not complete.");
}
