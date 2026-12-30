import assert from "node:assert/strict";

/** Fail closed if the real layout has drifted; never patch an unknown copy. */
function replaceOnce(input: string, oldValue: string, newValue: string): string {
  const first = input.indexOf(oldValue);
  assert.ok(
    first >= 0 && first === input.lastIndexOf(oldValue),
    "TEST overlay expected one exact layout anchor",
  );
  return input.slice(0, first) + newValue + input.slice(first + oldValue.length);
}

/** Applies only in a disposable synthetic web copy, never to the template. */
export function testLayout(original: string): string {
  let output = replaceOnce(
    original,
    'import { createDocumentApi } from "../composition/createDocumentApi";',
    'import { createDocumentApi } from "../composition/createDocumentApi.web";\nimport { LiveAppControls } from "../composition/LiveAppControls";',
  );
  output = replaceOnce(
    output,
    "  const [attempt, setAttempt] = useState(0);",
    '  const [attempt, setAttempt] = useState(0);\n  const [testStopped, setTestStopped] = useState(false);\n  const [testHost, setTestHost] = useState<Composition["testHost"] | null>(null);',
  );
  output = replaceOnce(
    output,
    "    return documentOwner.start(\n      (session) => {\n        setBound({ session, key: ++sessionKey.current });\n      },\n      (error) => {",
    "    if (testStopped) { return; }\n    return documentOwner.start(\n      (session) => {\n        setBound({ session, key: ++sessionKey.current });\n        setTestHost(session.testHost);\n      },\n      (error) => {",
  );
  output = replaceOnce(
    output,
    "  }, [attempt, choice, ownership.recoveryRevision]);",
    "  }, [attempt, choice, ownership.recoveryRevision, testStopped]);",
  );
  output = replaceOnce(
    output,
    "      <DocumentSession document={composition?.document ?? null} views={composition?.views ?? null}>",
    "      <DocumentSession document={testStopped ? null : composition?.document ?? null} views={testStopped ? null : composition?.views ?? null}>",
  );
  output = replaceOnce(
    output,
    "      </DocumentSession>",
    "      </DocumentSession>\n      {testHost ? <LiveAppControls host={testHost} stopped={testStopped} onStop={() => { setTestStopped(true); }} onRestart={() => { setTestStopped(false); }} /> : null}",
  );
  return output;
}

/** Factory is selected by a file present only in this synthetic TEST web copy. */
export function testFactory(testId: string): string {
  assert.match(testId, /^test-[a-z0-9-]{1,43}$/u);
  return `import { createDocumentLiveTestHost, DocumentLiveTestStartError } from "./DocumentLiveTestHost.web.ts";
import { DocumentSessionCleanupError } from "./DocumentSessionOwner";
import type { DocumentBrowserHostCleanup } from "./DocumentBrowserHostCustody.ts";
export type TestHost = Extract<Awaited<ReturnType<typeof createDocumentLiveTestHost>>, { status: "ready" }>;
const testId = ${JSON.stringify(testId)};
let created = false;
async function requireRelease(report: DocumentBrowserHostCleanup, retry: () => Promise<DocumentBrowserHostCleanup>): Promise<void> {
  if (!report.complete) {
    throw new DocumentSessionCleanupError(report, async () => {
      const later = await retry();
      if (!later.complete) { throw new Error("TEST cleanup remains incomplete"); }
    });
  }
}
export async function createDocumentApi(bootstrap?: "create" | "open") {
  void bootstrap;
  try {
    const host = await createDocumentLiveTestHost({ testId, bootstrap: created ? "open" : "create" });
    if (host.status !== "ready") { throw new Error("TEST Host was not admitted"); }
    created = true;
    return {
      document: host.document,
      views: host.views,
      updates: undefined,
      testHost: host,
      close: async () => { await requireRelease(await host.close(), host.retryCleanup); },
      retryCleanup: async () => { await requireRelease(await host.retryCleanup(), host.retryCleanup); },
    };
  } catch (error) {
    if (error instanceof DocumentLiveTestStartError && !error.cleanup.complete) {
      throw new DocumentSessionCleanupError(error, async () => {
        const later = await error.retryCleanup();
        if (!later.complete) { throw new Error("TEST startup cleanup remains incomplete"); }
      });
    }
    throw error;
  }
}
`;
}

/** Typed TEST controls receive one Host explicitly; there is no global registry. */
export const testControls = `import { useEffect, useRef, useState } from "react";
import type { UpdateHandle } from "live-module-updates";
import type { TestHost } from "./createDocumentApi.web";

type Held = { readonly gate: ReturnType<TestHost["holdNextRead"]>; readonly read: ReturnType<TestHost["document"]["read"]> };
export function LiveAppControls({ host, stopped, onStop, onRestart }: { readonly host: TestHost; readonly stopped: boolean; readonly onStop: () => void; readonly onRestart: () => void }) {
  const [phase, setPhase] = useState("ready");
  const [attempt, setAttempt] = useState("");
  const [traceRevision, setTraceRevision] = useState(0);
  const current = useRef(host);
  const held = useRef<Held | null>(null);
  const update = useRef<UpdateHandle | null>(null);
  useEffect(() => {
    if (!stopped) {
      if (current.current !== host) { current.current = host; setPhase("ready"); }
      return;
    }
    let active = true;
    void host.close().then((result) => { if (active) { setPhase(result.complete ? "closed" : "cleanup-required"); } return null; }, () => { if (active) { setPhase("close-failed"); } return null; });
    return () => { active = false; };
  }, [host, stopped]);
  useEffect(() => () => { held.current?.gate.release(); }, []);
  const hold = () => {
    const gate = host.holdNextRead();
    const read = host.document.read();
    void read.catch(() => null);
    held.current = { gate, read };
    void gate.entered.then(() => { setPhase("held"); return null; }, () => { setPhase("hold-failed"); return null; });
  };
  const publish = () => {
    const started = host.startUpdate("b");
    if (started.status === "unknown") { setPhase("update-unknown"); return; }
    if (started.status === "refused") { setPhase("update-refused"); return; }
    update.current = started.handle;
    setAttempt(started.handle.attemptId);
    void started.handle.firstPublication.then((result) => { setPhase(result.status === "committed" ? "published" : "not-committed"); return null; });
  };
  const release = () => {
    const selection = held.current;
    const original = update.current;
    if (selection === null || original === null) { setPhase("missing-hold"); return; }
    selection.gate.release();
    void Promise.all([selection.read, original.completion]).then(async ([old, result]) => {
      const receipt = await host.original(original.attemptId);
      setPhase(old.status === "found" && old.document.revision === 1 && result.publication.status === "committed" && receipt.status === "known" && receipt.receipt?.status === "committed" ? "settled" : "bad-receipt");
      return null;
    }, () => { setPhase("release-failed"); return null; });
  };
  const rejectC = () => {
    const before = host.inspect();
    const result = host.startUpdate("c");
    const after = host.inspect();
    setPhase(result.status === "refused" && result.reason === "candidate-not-approved" && before.loadsA === after.loadsA && before.loadsB === after.loadsB ? "c-refused" : "bad-refusal");
  };
  const receipt = () => {
    void host.original(attempt).then((result) => { setPhase(result.status === "known" && result.receipt?.status === "committed" ? "receipt-reopened" : "receipt-missing"); return null; }, () => { setPhase("receipt-failed"); return null; });
  };
  return <section data-testid="live-app-controls">
    <output data-testid="live-app-phase">{phase}</output>
    <output data-testid="live-app-trace" data-revision={traceRevision}>{JSON.stringify(host.trace())}</output>
    <button data-testid="live-app-refresh-trace" onClick={() => { setTraceRevision((revision) => revision + 1); }}>Refresh TEST trace</button>
    <button data-testid="live-app-hold" onClick={hold}>Hold A read</button>
    <button data-testid="live-app-publish" onClick={publish}>Publish B</button>
    <button data-testid="live-app-release" onClick={release}>Release A</button>
    <button data-testid="live-app-refuse" onClick={rejectC}>Refuse C</button>
    <button data-testid="live-app-stop" onClick={onStop}>Stop TEST session</button>
    <button data-testid="live-app-restart" onClick={() => { setPhase("starting"); onRestart(); }}>Reopen TEST session</button>
    <button data-testid="live-app-receipt" onClick={receipt}>Check original receipt</button>
  </section>;
}
`;
