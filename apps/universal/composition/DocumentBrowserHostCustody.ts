import type {
  BrowserAuthorityStore,
  BrowserHostCloseResult,
  BrowserHostSession,
} from "live-module-updates/browser";
import type { LiveSessionClose, LiveSessionRetry } from "@starter/document-gm/live";

type Observation<T> = PromiseSettledResult<T>;
type LiveCustody = {
  readonly close: () => Promise<LiveSessionClose>;
  readonly retryCleanup: () => Promise<LiveSessionRetry>;
};
type LiveEvidence = LiveSessionClose | LiveSessionRetry;
export interface DocumentBrowserHostCleanup {
  readonly live: Observation<LiveEvidence> | undefined;
  readonly host: Observation<BrowserHostCloseResult> | undefined;
  readonly journal: Observation<void> | undefined;
  readonly complete: boolean;
}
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
/** Owns only the browser Host and store; LMU retains generation ownership. */
export function createDocumentBrowserHostCustody(journal: BrowserAuthorityStore) {
  let browser: BrowserHostSession | undefined;
  let live: LiveCustody | undefined;
  let closedJournal = false;
  let initial: Promise<DocumentBrowserHostCleanup> | undefined;
  let retryFlight: Promise<DocumentBrowserHostCleanup> | undefined;
  let first: DocumentBrowserHostCleanup | undefined;
  let latest: DocumentBrowserHostCleanup | undefined;
  function setBrowser(value: BrowserHostSession) {
    browser = value;
  }
  function setLive(value: LiveCustody) {
    live = value;
  }
  async function attempt(retry: boolean): Promise<DocumentBrowserHostCleanup> {
    // Both must start before either is awaited: durable Host close reconciles
    // unknown publications which can retain LMU's close flight.
    const liveFlight =
      live === undefined
        ? undefined
        : observe(() => (retry ? live!.retryCleanup() : live!.close()));
    const hostFlight =
      browser === undefined
        ? undefined
        : observe(() => (retry ? browser!.retryCleanup() : browser!.close()));
    const [liveResult, hostResult] = await Promise.all([liveFlight, hostFlight]);
    const liveReleased =
      liveResult === undefined ||
      (liveResult.status === "fulfilled" && liveResult.value.ownerReleased);
    const hostReleased =
      hostResult === undefined ||
      (hostResult.status === "fulfilled" &&
        hostResult.value.complete &&
        hostResult.value.runtimeReleased &&
        hostResult.value.bootstrapReleased &&
        hostResult.value.pendingCalls === 0 &&
        hostResult.value.uncertainMutations === 0);
    let journalResult: Observation<void> | undefined;
    if (liveReleased && hostReleased && !closedJournal) {
      journalResult = await observe(() => journal.close());
      closedJournal = journalResult.status === "fulfilled";
    }
    return {
      live: liveResult,
      host: hostResult,
      journal: journalResult,
      complete: liveReleased && hostReleased && closedJournal,
    };
  }
  function close() {
    if (initial === undefined) {
      const flight = Promise.withResolvers<DocumentBrowserHostCleanup>();
      initial = flight.promise;
      void attempt(false).then((result) => {
        first = result;
        latest = result;
        flight.resolve(result);
        return null;
      }, flight.reject);
    }
    return initial;
  }
  function retryCleanup() {
    if (initial === undefined || first === undefined) {
      return Promise.reject(new Error("Initial close must settle before cleanup retry."));
    }
    if (latest?.complete === true) {
      return Promise.resolve(latest);
    }
    if (retryFlight === undefined) {
      const flight = Promise.withResolvers<DocumentBrowserHostCleanup>();
      retryFlight = flight.promise;
      void attempt(true).then(
        (result) => {
          retryFlight = undefined;
          latest = result;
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
  return { setBrowser, setLive, close, retryCleanup, original: () => first };
}
