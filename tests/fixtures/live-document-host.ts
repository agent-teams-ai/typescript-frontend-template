import { fstatSync } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { declareModule, implement } from "@get-modular/assembly";
import { required } from "@get-modular/core";
import { scoped } from "@get-modular/resources";
import { createDocument } from "@starter/document";
import type {
  DocumentStore,
  RenameDocument,
  RenameDocumentResult,
} from "@starter/document-contracts";
import { createMemoryDocumentStore } from "@starter/document/memory";
import {
  DocumentCapability,
  StoreCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";
import { createDocumentPreparation } from "@starter/document-gm/live";
import {
  createUpdateRuntime,
  type CompatibilityPort,
  type UpdateRuntime,
} from "live-module-updates";
import { createLiveAuthority, documentCandidate } from "./live-authority.ts";

interface NativeOwner {
  readonly descriptor: number;
  readonly device: number;
  readonly inode: number;
}

/** Observe the original descriptor identity, independently of LMU retirement bookkeeping. */
export function isOwnerOpen(owner: NativeOwner): boolean {
  try {
    const actual = fstatSync(owner.descriptor);
    return actual.dev === owner.device && actual.ino === owner.inode;
  } catch (cause) {
    if (cause instanceof Error && "code" in cause && cause.code === "EBADF") {
      return false;
    }
    throw cause;
  }
}

/** Native, finite TEST Host. Its state and publication authority outlive individual generations. */
export function createLiveDocumentHost(directory: string) {
  const native = createLiveAuthority("starter/document-test");
  const store = createMemoryDocumentStore();
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const owners = new Map<string, NativeOwner>();
  const released: string[] = [];
  const invoked: string[] = [];
  const preparation = createDocumentPreparation(store, (candidate) => {
    const generation = candidate.generationId;
    if (
      candidate.closureId !== `starter/document/${generation}` ||
      !["A", "B", "C", "broken"].includes(generation)
    ) {
      throw new Error("No exact trusted Document implementation was selected.");
    }
    const declaration = declareModule({
      moduleId: "starter/document",
      implementationId: `starter/document/${generation.toLowerCase()}`,
      owner: { authority: "starter", path: ["document"] },
      provides: [DocumentCapability.provide()],
      slots: [StoreCapability.slot("store", required())],
    });
    return implement<DocumentCapabilities>()(
      declaration,
      scoped(
        declaration.implementationId,
        async ({ store: borrowedStore }: { readonly store: DocumentStore }, { resources }) => {
          const file = await resources.setup({
            name: "document-provider",
            setup: () => open(join(directory, `${generation}.txt`), "w+"),
            cleanup: async (value) => {
              await value.close();
              released.push(generation);
            },
          });
          const identity = await file.stat();
          owners.set(generation, {
            descriptor: file.fd,
            device: identity.dev,
            inode: identity.ino,
          });
          await file.writeFile(generation);
          if (generation === "broken") {
            throw new Error("Selected provider failed after native acquisition.");
          }
          const checkOriginalOwner = async () => {
            const buffer = Buffer.alloc(generation.length);
            await file.read(buffer, 0, buffer.byteLength, 0);
            if (buffer.toString() !== generation) {
              throw new Error("Document used another generation's native owner.");
            }
          };
          const document = createDocument(borrowedStore);
          const instance = {
            read: document.read,
            rename: async (command: RenameDocument) => {
              await checkOriginalOwner();
              invoked.push(generation);
              if (generation === "A" && command.title === "Held A") {
                entered.resolve();
                await resume.promise;
                await checkOriginalOwner();
              }
              return await document.rename(command);
            },
          };
          return { instance, capabilities: { [DocumentCapability.id]: instance } };
        },
      ),
    );
  });
  const initialCandidate = documentCandidate("A");
  const compatibility: CompatibilityPort = {
    check: ({ candidate }) =>
      candidate.contract.id === DocumentCapability.id &&
      candidate.contract.revision === String(DocumentCapability.revision)
        ? { status: "compatible" }
        : { status: "refused", reason: "unsupported-document-contract" },
  };
  const baseline = native.authority.read();
  if (
    compatibility.check({ candidate: initialCandidate, current: baseline }).status !== "compatible"
  ) {
    throw new Error("Initial Document contract is unsupported.");
  }
  const initial = preparation.open({
    domainId: "starter/document-test",
    request: { attemptId: "initial", candidate: initialCandidate },
    baseline,
  });
  let runtime: UpdateRuntime<readonly [RenameDocument], RenameDocumentResult> | undefined;
  return {
    native,
    store,
    entered,
    resume,
    owners,
    released,
    invoked,
    start: async () => {
      const prepared = await initial.prepare();
      // The original initial owner remains here unless this constructor succeeds.
      runtime = createUpdateRuntime({
        domainId: "starter/document-test",
        authority: native.authority,
        initial: { candidate: initialCandidate, invoke: prepared.invoke, release: initial.close },
        compatibility,
        preparation,
        limits: { maxAttempts: 8, maxCandidates: 1, maxRetainedPredecessors: 1, maxActiveWork: 4 },
      });
      return runtime;
    },
    close: async () => {
      resume.resolve();
      const report = runtime === undefined ? await initial.close() : await runtime.close();
      if (!report.complete || (runtime !== undefined && !runtime.inspect().ownershipReleased)) {
        throw new Error("Native Document Host still owns cleanup or authority work.", {
          cause: report,
        });
      }
      native.dispose();
    },
  };
}
