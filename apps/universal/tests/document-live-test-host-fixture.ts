import { DocumentRetainedAdmissionError } from "../composition/DocumentBrowserHost.web.ts";
import {
  createDocumentLiveTestHost,
  createDocumentLiveTestHostRejectingRetainedB,
  DocumentLiveTestStartError,
  type DocumentLiveTestOptions,
} from "../composition/DocumentLiveTestHost.web.ts";

function expect(value: boolean, message: string): asserts value {
  if (!value) {
    throw new Error(message);
  }
}
type ReadyHost = Extract<
  Awaited<ReturnType<typeof createDocumentLiveTestHost>>,
  { status: "ready" }
>;
type View = ReturnType<ReadyHost["views"]["open"]>;

async function isEnabledBuild(): Promise<boolean> {
  const sentinel = new Error("TEST getter reached");
  try {
    // Off must refuse before reading even one input property.
    const result = await createDocumentLiveTestHost({
      get testId(): string {
        throw sentinel;
      },
      get bootstrap(): "create" {
        throw sentinel;
      },
    });
    expect(
      result.status === "disabled" && result.reason === "build-policy",
      "Off build did not refuse before acquisition",
    );
    return false;
  } catch (error) {
    if (error === sentinel) {
      return true;
    }
    throw error;
  }
}

async function checkInvalidIdentity(): Promise<void> {
  let coerced = false;
  const invalid = {
    toString: () => {
      coerced = true;
      return "synthetic";
    },
  };
  const options: DocumentLiveTestOptions = { testId: "placeholder", bootstrap: "create" };
  expect(
    Reflect.set(options, "testId", invalid),
    "TEST setup could not install the invalid identity",
  );
  try {
    await createDocumentLiveTestHost(options);
    throw new Error("A non-string identity was accepted");
  } catch (error) {
    expect(error instanceof TypeError && !coerced, "A non-string identity was coerced");
  }
}

async function exerciseReplacement(opened: ReadyHost, view: View): Promise<string> {
  expect((await opened.document.read()).status === "empty", "New TEST document was not empty");
  expect(
    (await opened.document.rename({ title: "Browser TEST", expectedRevision: 0 })).status ===
      "saved",
    "Initial GM generation did not save",
  );
  const confirmed = view.getSnapshot();
  expect(
    confirmed.status === "found" && confirmed.document.title === "Browser TEST",
    "The view did not observe the owner",
  );
  const held = opened.holdNextRead();
  try {
    const beforeHeld = opened.trace();
    const older = opened.document.read();
    await held.entered;
    expect(
      opened.trace().a.reads === beforeHeld.a.reads + 1 && opened.trace().b.reads === 0,
      "The held invocation did not enter A",
    );
    const update = opened.startUpdate("b");
    expect(update.status === "started", "The approved B update did not start");
    const attemptId = update.handle.attemptId;
    expect(opened.lastUpdate() === update.handle, "The original update handle was not retained");
    expect((await update.handle.firstPublication).status === "committed", "B was not published");
    const retained = update.handle.inspect().predecessorLifetime;
    expect(
      retained !== undefined &&
        retained.pendingWork > 0 &&
        (retained.cleanup.latest.status !== "settled" || !retained.cleanup.latest.report.complete),
      "A released before its admitted read settled",
    );
    expect(opened.inspect().closureId === "test/document/b", "Authority did not select B");
    expect(opened.trace().a.closeCalls === 0, "A native custody closed while its read was held");
    const beforeSave = opened.trace();
    expect(
      (await opened.document.rename({ title: "B live", expectedRevision: 1 })).status === "saved",
      "B did not save",
    );
    expect(
      opened.trace().b.writes === beforeSave.b.writes + 1 &&
        opened.trace().a.writes === beforeSave.a.writes,
      "The new save did not enter B",
    );
    let oldSettled = false;
    void older.then(() => {
      oldSettled = true;
      return null;
    });
    await Promise.resolve();
    expect(!oldSettled, "A did not retain its in-flight read");
    held.release();
    const stale = await older;
    expect(
      stale.status === "found" && stale.document.revision === 1,
      "The original A read did not return its own snapshot",
    );
    const current = view.getSnapshot();
    expect(
      current.status === "found" &&
        current.document.title === "B live" &&
        current.document.revision === 2,
      "A's stale result rolled back the confirmed view",
    );
    const completion = await update.handle.completion;
    expect(
      completion.publication.status === "committed",
      "The original update did not settle committed",
    );
    const retired = completion.predecessorLifetime;
    expect(
      retired !== undefined &&
        retired.cleanup.latest.status === "settled" &&
        retired.cleanup.latest.report.complete,
      "A did not retire after its read settled",
    );
    expect(
      opened.trace().a.closeCalls === 1 && opened.trace().a.closed === 1,
      "A native custody did not close exactly once",
    );
    const receipt = await opened.original(attemptId);
    expect(
      receipt.status === "known" && receipt.receipt?.status === "committed",
      "The original receipt is missing",
    );
    const beforeC = opened.inspect();
    const rejected = opened.startUpdate("c");
    expect(
      rejected.status === "refused" && rejected.reason === "candidate-not-approved",
      "Unknown candidate C was not refused",
    );
    const afterC = opened.inspect();
    expect(
      beforeC.closureId === afterC.closureId &&
        beforeC.loadsA === afterC.loadsA &&
        beforeC.loadsB === afterC.loadsB,
      "Refused C reached the loader",
    );
    return attemptId;
  } finally {
    held.release();
  }
}

async function checkExclusive(id: string): Promise<void> {
  try {
    await createDocumentLiveTestHost({ testId: id, bootstrap: "open" });
    throw new Error("A second TEST Host unexpectedly acquired the same domain");
  } catch (error) {
    expect(
      error instanceof DocumentLiveTestStartError &&
        error.reason === "domain-busy" &&
        error.cleanup.complete,
      "The duplicate Host did not refuse and release its journal",
    );
  }
}

async function checkRetainedRefusal(id: string): Promise<void> {
  const entries = { prepare: 0, load: 0, "admit-b": 0 };
  try {
    await createDocumentLiveTestHostRejectingRetainedB(
      { testId: id, bootstrap: "open" },
      (stage) => {
        entries[stage]++;
      },
    );
    throw new Error("Retained B unexpectedly passed the restricted TEST policy");
  } catch (error) {
    expect(
      error instanceof DocumentLiveTestStartError &&
        error.reason === "start-failed" &&
        error.cause instanceof DocumentRetainedAdmissionError &&
        error.cause.code === "document.retained-generation-not-admitted" &&
        error.cleanup.complete,
      "Retained B did not refuse and release authority",
    );
  }
  expect(entries["admit-b"] === 1, "Retained B admission was not evaluated");
  expect(
    entries.prepare === 0 && entries.load === 0,
    "Refused retained B reached preparation or provider loading",
  );
}

async function checkReopen(id: string, attemptId: string): Promise<void> {
  const reopened = await createDocumentLiveTestHost({ testId: id, bootstrap: "open" });
  expect(reopened.status === "ready", "Retained TEST authority did not reopen");
  try {
    expect(
      reopened.inspect().closureId === "test/document/b",
      "The committed B authority was not recovered",
    );
    expect(reopened.inspect().loadsB === 1, "The approved B entry was not reconstructed");
    expect(
      reopened.trace().a.closeCalls === 0 && reopened.trace().b.finalizers === 0,
      "Reopened Host did not start fresh per-instance counters",
    );
    const receipt = await reopened.original(attemptId);
    expect(
      receipt.status === "known" && receipt.receipt?.status === "committed",
      "The original receipt was not retained on reopen",
    );
    // The Document store is deliberately memory-only; only authority persists.
    expect(
      (await reopened.document.read()).status === "empty",
      "Unexpected persistence of the in-memory document",
    );
  } finally {
    expect((await reopened.close()).complete, "Reopened TEST Host did not release");
  }
  expect(
    reopened.trace().a.closeCalls === 0 &&
      reopened.trace().b.closeCalls === 1 &&
      reopened.trace().b.closed === 1 &&
      reopened.trace().b.finalizers === 1,
    "Reopened B finalizer did not run exactly once",
  );
}

async function checkMissingJournal(): Promise<void> {
  const missing = `missing-${crypto.randomUUID()}`;
  try {
    await createDocumentLiveTestHost({ testId: missing, bootstrap: "open" });
    throw new Error("Missing journal was unexpectedly recreated");
  } catch (error) {
    expect(
      error instanceof DocumentLiveTestStartError &&
        error.reason === "domain-missing" &&
        error.cleanup.complete,
      "Missing journal did not fail closed",
    );
  }
}

async function runDocumentLiveTest(): Promise<string> {
  if (!(await isEnabledBuild())) {
    return "off: no browser authority acquired";
  }
  await checkInvalidIdentity();
  const id = `test-${crypto.randomUUID()}`;
  let identityReads = 0;
  let bootstrapReads = 0;
  const opened = await createDocumentLiveTestHost({
    get testId() {
      identityReads++;
      return identityReads === 1 ? id : "different-id";
    },
    get bootstrap(): "create" | "open" {
      bootstrapReads++;
      return bootstrapReads === 1 ? "create" : "open";
    },
  });
  expect(
    identityReads === 1 && bootstrapReads === 1,
    "TEST identity and bootstrap were not captured once",
  );
  expect(opened.status === "ready", "TEST Host did not attach");
  let attemptId = "";
  try {
    attemptId = await exerciseReplacement(opened, opened.views.open());
    await checkExclusive(id);
  } finally {
    expect((await opened.close()).complete, "TEST Host did not release session and authority");
  }
  const finalTrace = opened.trace();
  expect(
    finalTrace.a.closeCalls === 1 &&
      finalTrace.a.closed === 1 &&
      finalTrace.b.closeCalls === 1 &&
      finalTrace.b.closed === 1 &&
      finalTrace.b.finalizers === 1,
    "Generation custody/finalizer did not close exactly once",
  );
  await checkRetainedRefusal(id);
  await checkReopen(id, attemptId);
  await checkMissingJournal();
  return "on: A retained, B saved, C refused, receipt reopened";
}
Object.assign(globalThis, { documentLiveTestProbe: runDocumentLiveTest() });
