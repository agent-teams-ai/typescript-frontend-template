import {
  createDocumentLiveTestHost,
  DocumentLiveTestStartError,
} from "../../apps/universal/composition/DocumentLiveTestHost.web.ts";

function expect(value: boolean, message: string): asserts value {
  if (!value) {
    throw new Error(message);
  }
}

async function runDocumentLiveTest(): Promise<string> {
  if (process.env.EXPO_PUBLIC_DOCUMENT_TEST_LIVE !== "1") {
    // Hostile getters prove the build gate occurs before reading any input.
    const result = await createDocumentLiveTestHost({
      get testId(): string {
        throw new Error("Off build read identity");
      },
      get bootstrap(): "create" {
        throw new Error("Off build read bootstrap");
      },
    });
    expect(
      result.status === "disabled" && result.reason === "build-policy",
      "Off build did not refuse before acquisition",
    );
    return "off: no browser authority acquired";
  }
  let coerced = false;
  const invalid = {
    toString: () => {
      coerced = true;
      return "synthetic";
    },
  };
  try {
    await createDocumentLiveTestHost({ testId: invalid as unknown as string, bootstrap: "create" });
    throw new Error("A non-string identity was accepted");
  } catch (error) {
    expect(error instanceof TypeError && !coerced, "A non-string identity was coerced");
  }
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
  const view = opened.views.open();
  try {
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
  } finally {
    const close = await opened.close();
    expect(close.complete, "TEST Host did not release session and authority");
  }
  const reopened = await createDocumentLiveTestHost({ testId: id, bootstrap: "open" });
  expect(reopened.status === "ready", "Retained TEST authority did not reopen");
  try {
    // Document data is deliberately memory-only; only the authority journal persists.
    expect(
      (await reopened.document.read()).status === "empty",
      "Unexpected persistence of the in-memory document",
    );
  } finally {
    expect((await reopened.close()).complete, "Reopened TEST Host did not release");
  }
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
  return "on: initial GM attached, saved, domain locked, journal reopened";
}

Object.assign(globalThis, { documentLiveTestProbe: runDocumentLiveTest() });
