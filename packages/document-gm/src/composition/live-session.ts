import { assemblyFor } from "@get-modular/assembly";
import { createScope, type CloseReport, type Scope } from "@get-modular/resources";
import type { ConfirmedDocumentViews } from "@starter/document-contracts";
import {
  ConfirmedDocumentCapability,
  type DocumentCapabilities,
} from "@starter/document-gm-contracts";
import type { CloseSnapshot, RuntimeSnapshot, UpdateRuntime } from "live-module-updates";
import { createConfirmedSession } from "./confirmed-session.js";
import { confirmedInput } from "./host-confirmed.inputs.js";
import { confirmedViewEntry } from "./confirmed-view.js";
import { DocumentSessionClosedError } from "./document-lifetime.js";
import { createLiveDocumentFacade, LiveDocumentError } from "./live-facade.js";
import type { DocumentOperation, DocumentOperationResult } from "./live-document.js";

type Observation<T> = PromiseSettledResult<T>;
type OwnerObservation = Observation<CloseReport> | { readonly status: "not-started" };
export interface LiveSessionClose {
  readonly original: Observation<CloseSnapshot>;
  readonly views: Observation<CloseReport>;
  readonly owner: OwnerObservation;
  readonly ownerReleased: boolean;
}
export interface LiveSessionRetry {
  readonly original: Observation<CloseSnapshot>;
  readonly current: Observation<RuntimeSnapshot>;
  readonly views: Observation<CloseReport>;
  readonly owner: OwnerObservation;
  readonly ownerReleased: boolean;
}
/** Preserves startup failure and a handle for explicitly retrying cleanup. */
export class LiveDocumentSessionStartError extends Error {
  readonly cleanup: LiveSessionClose;
  readonly retryCleanup: () => Promise<LiveSessionRetry>;
  constructor(
    cause: unknown,
    cleanup: LiveSessionClose,
    retryCleanup: () => Promise<LiveSessionRetry>,
  ) {
    super("Document activation failed with cleanup debt.", { cause });
    this.name = "LiveDocumentSessionStartError";
    this.cleanup = cleanup;
    this.retryCleanup = retryCleanup;
  }
}

/** Start synchronously; capture a thrown or rejected owner without suppressing siblings. */
function observe<T>(call: () => Promise<T>): Promise<Observation<T>> {
  try {
    return Promise.resolve(call()).then(
      (value): Observation<T> => Object.freeze({ status: "fulfilled", value }),
      (reason: unknown): Observation<T> => Object.freeze({ status: "rejected", reason }),
    );
  } catch (reason) {
    return Promise.resolve(Object.freeze({ status: "rejected", reason }));
  }
}

function gateViews(views: ConfirmedDocumentViews, closing: () => boolean): ConfirmedDocumentViews {
  return {
    open() {
      if (closing()) {
        throw new DocumentSessionClosedError();
      }
      const view = views.open();
      return {
        getSnapshot() {
          if (closing()) {
            throw new DocumentSessionClosedError();
          }
          return view.getSnapshot();
        },
        subscribe(listener: () => void) {
          if (closing()) {
            throw new DocumentSessionClosedError();
          }
          return view.subscribe(() => {
            if (!closing()) {
              listener();
            }
          });
        },
        close: () => view.close(),
      };
    },
  };
}

async function openViews(
  confirmed: ReturnType<typeof createConfirmedSession>["readonly"],
  subscribers: Scope,
): Promise<ConfirmedDocumentViews> {
  const preparation = await assemblyFor<DocumentCapabilities>().prepare({
    profileId: "starter/live-document-views",
    modules: [confirmedViewEntry],
    roots: { views: confirmedViewEntry },
    inputs: { confirmed: confirmedInput },
  });
  if (preparation.status !== "prepared") {
    throw new Error("Document view composition was refused.", { cause: preparation });
  }
  const result = await preparation.prepared.run({
    scope: subscribers.resources,
    inputs: { confirmed: { [ConfirmedDocumentCapability.id]: confirmed } },
  });
  if (result.status !== "succeeded") {
    throw new Error("Document views could not start.", { cause: result });
  }
  return result.roots.views;
}

/**
 * Takes ownership of a trusted, already admitted runtime. Its initial generation
 * bypasses createDocumentPreparation and must be qualified by its Host first.
 * This session is not an admission Host; LMU remains the generation owner.
 */
export function createLiveDocumentSession(
  runtime: UpdateRuntime<readonly [DocumentOperation], DocumentOperationResult>,
) {
  return createLiveDocumentSessionForTest(runtime, {
    owner: createScope({ name: "document-confirmed-owner" }),
    subscribers: createScope({ name: "document-confirmed-views" }),
  });
}

/** TEST seam; callers of the live API cannot substitute lifetime scopes. */
export async function createLiveDocumentSessionForTest(
  runtime: UpdateRuntime<readonly [DocumentOperation], DocumentOperationResult>,
  scopes: {
    readonly owner: Scope;
    readonly subscribers: Scope;
    readonly closeObserved?: PromiseWithResolvers<void>;
  },
) {
  const { owner, subscribers } = scopes;
  let closing = false;
  let active = 0;
  const drains = new Set<() => void>();
  let closeFlight: Promise<LiveSessionClose> | undefined;
  let retryFlight: Promise<LiveSessionRetry> | undefined;
  let original: Observation<CloseSnapshot> | undefined;
  let released = false;
  const invoke = async <T>(call: () => Promise<T>): Promise<T> => {
    if (closing) {
      throw new DocumentSessionClosedError();
    }
    active++;
    try {
      return await call();
    } finally {
      active--;
      if (active === 0) {
        for (const resolve of drains) {
          resolve();
        }
        drains.clear();
      }
    }
  };
  const waitForCalls = () =>
    active === 0
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          drains.add(resolve);
        });
  const releaseOwner = async (): Promise<OwnerObservation> => {
    if (released) {
      return { status: "not-started" };
    }
    const report = await observe(() => owner.control.close());
    if (report.status === "fulfilled" && report.value.complete && report.value.settled) {
      released = true;
    }
    return report;
  };
  async function closeOnce(): Promise<LiveSessionClose> {
    // Start both synchronously: detach subscribers and close LMU admission.
    const viewsClosed = observe(() => subscribers.control.close());
    const runtimeClosed = observe(() => runtime.close());
    const [views, native] = await Promise.all([viewsClosed, runtimeClosed]);
    original = native;
    scopes.closeObserved?.resolve();
    await waitForCalls();
    let ownerResult: OwnerObservation = { status: "not-started" };
    if (
      views.status === "fulfilled" &&
      views.value.complete &&
      views.value.settled &&
      native.status === "fulfilled" &&
      native.value.complete &&
      native.value.snapshot.ownershipReleased
    ) {
      ownerResult = await releaseOwner();
    }
    return { original: native, views, owner: ownerResult, ownerReleased: released };
  }
  async function retryOnce(): Promise<LiveSessionRetry> {
    if (original === undefined || !closing) {
      throw new Error("Close must settle before retrying cleanup.");
    }
    const viewsClosed = observe(() => subscribers.control.close());
    const nativeRetry = observe(async () => {
      // A failed observation may have occurred before close reached LMU. Its
      // synchronous closed flag is the authority for retrying that same close.
      if (!runtime.inspect().closed) {
        await runtime.close();
      }
      return await runtime.retryCleanup();
    });
    const [views, current] = await Promise.all([viewsClosed, nativeRetry]);
    await waitForCalls();
    let ownerResult: OwnerObservation = { status: "not-started" };
    if (
      views.status === "fulfilled" &&
      views.value.complete &&
      views.value.settled &&
      current.status === "fulfilled" &&
      current.value.ownershipReleased
    ) {
      ownerResult = await releaseOwner();
    }
    return { original, current, views, owner: ownerResult, ownerReleased: released };
  }
  function retryCleanup() {
    if (retryFlight === undefined) {
      const flight = Promise.withResolvers<LiveSessionRetry>();
      retryFlight = flight.promise;
      void retryOnce().then(
        (result) => {
          retryFlight = undefined;
          flight.resolve(result);
          return null;
        },
        (error: unknown) => {
          retryFlight = undefined;
          flight.reject(error);
          return null;
        },
      );
    }
    return retryFlight;
  }
  try {
    const confirmed = createConfirmedSession(owner.resources);
    const openedViews = await openViews(confirmed.readonly, subscribers);
    const document = confirmed.bind(
      createLiveDocumentFacade(runtime),
      invoke,
      (error) => error instanceof LiveDocumentError && error.failure.kind === "refused",
    );
    const views = gateViews(openedViews, () => closing);
    return {
      document,
      views,
      close() {
        closing = true;
        if (closeFlight === undefined) {
          const flight = Promise.withResolvers<LiveSessionClose>();
          closeFlight = flight.promise;
          void closeOnce().then(flight.resolve, flight.reject);
        }
        return closeFlight;
      },
      retryCleanup,
    };
  } catch (error) {
    closing = true;
    const result = await closeOnce();
    if (!result.ownerReleased) {
      throw new LiveDocumentSessionStartError(error, result, retryCleanup);
    }
    throw error;
  }
}
