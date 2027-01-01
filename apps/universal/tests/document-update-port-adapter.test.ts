import assert from "node:assert/strict";
import { test } from "node:test";
import type { UpdateHandle, UpdateSnapshot } from "live-module-updates";
import type { createDocumentBrowserUpdates } from "../composition/DocumentBrowserUpdates.ts";
import { createDocumentUpdatePort } from "../composition/DocumentUpdatePortAdapter.ts";

const candidate = {
  generationId: "generation/1",
  closureId: "product/document/update-v2",
  contract: { id: "document", revision: "1" },
  profile: "cooperative-operation-v1",
} as const;
const head = { generationId: "initial", revision: "0" };
const request = {
  domainId: "document",
  attemptId: "first",
  candidate,
  expectedHead: head,
  basis: "0",
};
const unknown: UpdateSnapshot = {
  attemptId: "first",
  candidate,
  planning: { status: "pending" },
  preparation: { status: "not-started" },
  publication: { status: "unknown" },
  adoption: { status: "not-requested" },
  holds: [],
  settled: true,
};
const receipt = {
  status: "committed",
  request,
  previousHead: head,
  head: { generationId: candidate.generationId, revision: "1" },
} as const;
const committed: UpdateSnapshot = {
  ...unknown,
  publication: { status: "committed", receipt },
  adoption: { status: "observed", generationId: candidate.generationId },
};

void test("the port preserves the exact unknown attempt and never reconciles a previous handle", async () => {
  let reconciles = 0;
  const seen: string[] = [];
  const handle: UpdateHandle = {
    attemptId: "first",
    inspect: () => unknown,
    firstPublication: Promise.resolve(unknown.publication),
    completion: Promise.resolve(unknown),
    reconcile: async () => {
      reconciles++;
      return committed;
    },
    retryCleanup: async () => committed,
  };
  let currentId = "second";
  const host: ReturnType<typeof createDocumentBrowserUpdates> = {
    current: () => "product/document/update-v2",
    attemptId: () => currentId,
    start: () => ({ status: "unknown", attemptId: "second" }),
    last: () => (currentId === "first" ? handle : undefined),
    original: async (id) => {
      seen.push(id);
      return { status: "unknown" };
    },
  };
  const port = createDocumentUpdatePort(host);
  assert.deepEqual(port.start("update"), { status: "unknown", attemptId: "second" });
  assert.deepEqual(await port.reconcile(), { status: "original", disposition: undefined });
  assert.deepEqual(await port.retryCleanup(), { status: "unavailable" });
  assert.deepEqual(seen, ["second"]);
  assert.equal(reconciles, 0);
  currentId = "first";
  assert.deepEqual(await port.reconcile(), {
    status: "reconciled",
    publication: "committed",
    outstandingHolds: 0,
    current: "product/document/update-v2",
  });
  assert.equal(reconciles, 1);
});

void test("first unknown observation stays unknown and a stale attempt cannot borrow the handle", async () => {
  const handle: UpdateHandle = {
    attemptId: "first",
    inspect: () => unknown,
    firstPublication: Promise.resolve(unknown.publication),
    completion: Promise.resolve(unknown),
    reconcile: async () => unknown,
    retryCleanup: async () => unknown,
  };
  let currentId = "first";
  const host: ReturnType<typeof createDocumentBrowserUpdates> = {
    current: () => "initial",
    attemptId: () => currentId,
    start: () => ({ status: "started", handle }),
    last: () => handle,
    original: async () => ({ status: "unknown" }),
  };
  const port = createDocumentUpdatePort(host);
  assert.deepEqual(port.start("update"), { status: "started", attemptId: "first" });
  assert.deepEqual(await port.observe(), { status: "unknown" });
  currentId = "other";
  assert.deepEqual(await port.observe(), { status: "unavailable" });
});

void test("committed UI status requires the original committed receipt", async () => {
  const handle: UpdateHandle = {
    attemptId: "first",
    inspect: () => committed,
    firstPublication: Promise.resolve(committed.publication),
    completion: Promise.resolve(committed),
    reconcile: async () => committed,
    retryCleanup: async () => committed,
  };
  let returnReceipt = false;
  const host: ReturnType<typeof createDocumentBrowserUpdates> = {
    current: () => "product/document/update-v2",
    attemptId: () => "first",
    start: () => ({ status: "started", handle }),
    last: () => handle,
    original: async () =>
      returnReceipt
        ? { status: "known", request, disposition: "completed", receipt }
        : { status: "unknown" },
  };
  const port = createDocumentUpdatePort(host);
  assert.deepEqual(await port.observe(), { status: "not-confirmed", publication: "committed" });
  returnReceipt = true;
  assert.deepEqual(await port.observe(), {
    status: "committed",
    current: "product/document/update-v2",
    outstandingHolds: 0,
    adoption: { status: "observed", generationId: "generation/1" },
  });
});

void test("a mismatched adoption never verifies the published generation", async () => {
  const mismatch: UpdateSnapshot = {
    ...committed,
    adoption: { status: "observed", generationId: "generation/other" },
  };
  const handle: UpdateHandle = {
    attemptId: "first",
    inspect: () => mismatch,
    firstPublication: Promise.resolve(mismatch.publication),
    completion: Promise.resolve(mismatch),
    reconcile: async () => mismatch,
    retryCleanup: async () => mismatch,
  };
  const host: ReturnType<typeof createDocumentBrowserUpdates> = {
    current: () => "product/document/update-v2",
    attemptId: () => "first",
    start: () => ({ status: "started", handle }),
    last: () => handle,
    original: async () => ({ status: "known", request, disposition: "completed", receipt }),
  };
  assert.deepEqual(await createDocumentUpdatePort(host).observe(), {
    status: "committed",
    current: "product/document/update-v2",
    outstandingHolds: 0,
    adoption: { status: "not-observed" },
  });
});

void test("a newer retained attempt invalidates old observe, reconcile and cleanup replies", async () => {
  for (const operation of ["observe", "reconcile", "retryCleanup"] as const) {
    let complete!: (result: UpdateSnapshot) => void;
    const pending = new Promise<UpdateSnapshot>((resolve) => {
      complete = resolve;
    });
    const handle: UpdateHandle = {
      attemptId: "first",
      inspect: () => unknown,
      firstPublication: Promise.resolve(committed.publication),
      completion: pending,
      reconcile: () => pending,
      retryCleanup: () => pending,
    };
    let currentId = "first";
    let originals = 0;
    const host: ReturnType<typeof createDocumentBrowserUpdates> = {
      current: () => "initial",
      attemptId: () => currentId,
      start: () => ({ status: "started", handle }),
      last: () => (currentId === "first" ? handle : undefined),
      original: async () => {
        originals++;
        return { status: "unknown" };
      },
    };
    const port = createDocumentUpdatePort(host);
    const waiting = port[operation]();
    await Promise.resolve();
    currentId = "second";
    complete(committed);
    assert.deepEqual(await waiting, { status: "unavailable" });
    assert.equal(originals, 0);
  }
});

void test("a late original lookup cannot be attributed to a newer unknown attempt", async () => {
  let complete!: (value: { readonly status: "unknown" }) => void;
  const pending = new Promise<{ readonly status: "unknown" }>((resolve) => {
    complete = resolve;
  });
  let currentId = "first";
  const host: ReturnType<typeof createDocumentBrowserUpdates> = {
    current: () => "initial",
    attemptId: () => currentId,
    start: () => ({ status: "unknown", attemptId: currentId }),
    last: () => {
      return;
    },
    original: () => pending,
  };
  const port = createDocumentUpdatePort(host);
  const waiting = port.reconcile();
  currentId = "second";
  complete({ status: "unknown" });
  assert.deepEqual(await waiting, { status: "unavailable" });
});
