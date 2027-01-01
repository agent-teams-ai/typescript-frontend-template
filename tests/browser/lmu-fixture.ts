import { declareModule, implement } from "@get-modular/assembly";
import { required } from "@get-modular/core";
import { scoped } from "@get-modular/resources";
import { createDocument } from "@starter/document";
import { createMemoryDocumentStore } from "@starter/document/memory";
import type { DocumentApi, DocumentStore } from "@starter/document-contracts";
import {
  documentIdentity,
  DocumentCapability,
  StoreCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";
import { createDocumentPreparation, createLiveDocumentFacade } from "@starter/document-gm/live";
import type { DocumentOperation, DocumentOperationResult } from "@starter/document-gm/live";
import {
  openBrowserAuthorityStore,
  type BrowserDomainOptions,
  type BrowserHostAttachOptions,
  type BrowserHostSession,
} from "live-module-updates/browser";
import type { CandidateDescription } from "live-module-updates";

function expect(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function createFixture() {
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const actualStore = createMemoryDocumentStore();
  const loads: string[] = [];
  const calls: string[] = [];
  const releases: string[] = [];
  const store: DocumentStore = {
    ...actualStore,
    renameIfRevision: async (command) => {
      if (command.title === "Held A") {
        entered.resolve();
        await resume.promise;
      }
      return await actualStore.renameIfRevision(command);
    },
  };
  const preparation = createDocumentPreparation(store, (candidate) => {
    const label = candidate.closureId === "test/document/a" ? "a" : "b";
    expect(candidate.closureId === `test/document/${label}`, "Unknown candidate was loaded");
    loads.push(label);
    const declaration = declareModule({
      moduleId: `${documentIdentity.namespace}/document`,
      implementationId: `test/document/${label}`,
      owner: { authority: "test", path: ["document"] },
      provides: [DocumentCapability.provide()],
      slots: [StoreCapability.slot("store", required())],
    });
    return implement<DocumentCapabilities>()(
      declaration,
      async ({ store: borrowed }, { resources }) => {
        await resources.setup({
          name: "generation-resource",
          setup: () => label,
          cleanup: (value) => {
            releases.push(value);
          },
        });
        const document = createDocument(borrowed);
        const instance: DocumentApi = {
          read: async () => {
            calls.push(label);
            return await document.read();
          },
          rename: async (command) => {
            calls.push(label);
            return await document.rename(command);
          },
        };
        return { instance, capabilities: { [DocumentCapability.id]: instance } };
      },
      scoped,
    );
  });
  const initial: CandidateDescription = {
    generationId: "a",
    closureId: "test/document/a",
    contract: { id: DocumentCapability.id, revision: String(DocumentCapability.revision) },
    profile: "cooperative-operation-v1",
  };
  const domain: BrowserDomainOptions = {
    domainId: "test/frontend-document",
    incarnation: "test-installation",
    initial,
    history: { retention: "recent", maxAttempts: 8, maxBytes: 1024 * 1024 },
  };
  const options: BrowserHostAttachOptions<readonly [DocumentOperation], DocumentOperationResult> = {
    preparation,
    compatibility: {
      check: ({ candidate }) =>
        candidate.contract.id === DocumentCapability.id && candidate.contract.revision === "1"
          ? { status: "compatible" }
          : { status: "refused", reason: "unsupported-document-contract" },
    },
    limits: { maxAttempts: 4, maxCandidates: 1, maxRetainedPredecessors: 1, maxActiveWork: 4 },
  };
  return { entered, resume, actualStore, loads, calls, releases, initial, domain, options };
}

async function deleteTestDatabase(databaseName: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const removal = indexedDB.deleteDatabase(databaseName);
    removal.addEventListener(
      "success",
      () => {
        resolve();
      },
      { once: true },
    );
    removal.addEventListener(
      "error",
      () => {
        reject(removal.error ?? new Error("Test database deletion failed"));
      },
      { once: true },
    );
    removal.addEventListener(
      "blocked",
      () => {
        reject(new Error("Test database deletion was blocked"));
      },
      {
        once: true,
      },
    );
  });
}

async function runBrowserQualification(): Promise<string> {
  const databaseName = `frontend-lmu-test-${crypto.randomUUID()}`;
  const journal = await openBrowserAuthorityStore({
    databaseName,
    persistence: "best-effort",
  });
  const { entered, resume, actualStore, loads, calls, releases, initial, domain, options } =
    createFixture();
  let session: BrowserHostSession | undefined;
  let ownershipReleased: (() => boolean) | undefined;
  let committedGeneration: string | undefined;
  let passed = false;
  try {
    session = await journal.create(domain);
    const attached = await session.attach(options);
    expect(attached.status === "attached", "Initial Document did not attach");
    const runtime = attached.runtime;
    const facade = createLiveDocumentFacade(runtime);
    ownershipReleased = () => runtime.inspect().ownershipReleased;
    const held = runtime.invoke({
      kind: "rename",
      command: { title: "Held A", expectedRevision: 0 },
    });
    await entered.promise;

    const request = session.createIntent({
      closureId: "test/document/b",
      contract: initial.contract,
      profile: "cooperative-operation-v1",
    });
    const update = runtime.startUpdate(request);
    expect(update.status !== "refused", "Replacement was refused");
    expect((await update.handle.firstPublication).status === "committed", "B was not published");
    const next = await runtime.invoke({
      kind: "rename",
      command: { title: "B", expectedRevision: 0 },
    });
    expect(
      next.status === "returned" &&
        next.generationId === request.candidate.generationId &&
        next.value.kind === "rename" &&
        next.value.result.status === "saved",
      "The new invocation did not save through B",
    );
    expect(releases.length === 0, "A was released before its held work completed");
    resume.resolve();
    const prior = await held;
    expect(
      prior.status === "returned" &&
        prior.generationId === "a" &&
        prior.value.kind === "rename" &&
        prior.value.result.status === "conflict",
      "The original invocation did not retain A and report the conflict",
    );
    const completion = await update.handle.completion;
    expect(completion.publication.status === "committed", "The original update did not settle");
    expect(releases.join(",") === "a", "A cleanup did not occur exactly once");
    const facadeRead = await facade.read();
    expect(
      facadeRead.status === "found" && facadeRead.document.title === "B",
      "The retained facade did not read B's state",
    );
    expect(calls.join(",") === "a,b,b", "The calls did not use distinct generations");
    expect(loads.join(",") === "a,b", "The generation loader ran an unexpected number of times");
    const original = await session.original(request.attemptId);
    expect(
      original.status === "known" && original.receipt?.status === "committed",
      "The original receipt is missing",
    );
    const rejectedRequest = session.createIntent({
      closureId: "test/document/incompatible",
      contract: { id: DocumentCapability.id, revision: "999" },
      profile: "cooperative-operation-v1",
    });
    const rejected = runtime.startUpdate(rejectedRequest);
    expect(rejected.status !== "refused", "The incompatible test could not enter planning");
    const rejectedResult = await rejected.handle.completion;
    expect(
      rejectedResult.planning.status === "refused" &&
        rejectedResult.preparation.status === "not-started" &&
        rejectedResult.publication.status === "not-requested",
      "The incompatible candidate was not refused before preparation",
    );
    expect(loads.join(",") === "a,b", "An incompatible candidate reached the loader");
    const saved = await actualStore.load();
    expect(
      saved.status === "found" && saved.document.title === "B" && saved.document.revision === 1,
      "The borrowed store lost its state",
    );
    const status = await journal.readStatus("test/frontend-document");
    expect(
      status?.candidate.generationId === request.candidate.generationId,
      "IndexedDB did not retain B",
    );
    committedGeneration = request.candidate.generationId;
    passed = true;
    return "A retained, B published, store preserved, original receipt recorded, lock released";
  } finally {
    resume.resolve();
    try {
      if (session !== undefined) {
        const closed = await session.close();
        expect(
          closed.complete && closed.runtimeReleased && closed.bootstrapReleased,
          "Browser session did not release ownership",
        );
      }
      if (passed) {
        expect(ownershipReleased?.() === true, "LMU still owns generation resources");
        expect(releases.join(",") === "a,b", "B cleanup did not occur exactly once");
        const reopened = await journal.openExisting(domain);
        try {
          expect(
            reopened.inspect().candidate.generationId === committedGeneration,
            "The committed generation was not recovered after the lock was released",
          );
          expect((await reopened.setEnabled(false)) === "applied", "Disabling was not applied");
          const disabled = await reopened.attach(options);
          expect(disabled.status === "disabled", "Disabled attach unexpectedly started a runtime");
          expect(loads.join(",") === "a,b", "Disabled attach reached the loader");
        } finally {
          expect((await reopened.close()).complete, "Reopened browser session did not close");
        }
      }
    } finally {
      await journal.close();
      await deleteTestDatabase(databaseName);
    }
  }
}

Object.assign(globalThis, { frontendLmuProbe: runBrowserQualification() });
