import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import type { StartUpdateResult, UpdateHandle } from "live-module-updates";
import { authorityContractCases } from "live-module-updates/testing";
import { createLiveAuthority, documentCandidate } from "../fixtures/live-authority.ts";
import { createLiveDocumentHost, isOwnerOpen } from "../fixtures/live-document-host.ts";

function started(result: StartUpdateResult): UpdateHandle {
  assert.notEqual(result.status, "refused");
  if (result.status === "refused") {
    throw new Error(result.reason);
  }
  return result.handle;
}

async function hostFor(context: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "starter-live-document-"));
  const host = createLiveDocumentHost(directory);
  context.after(async () => {
    await host.close();
    await rm(directory, { recursive: true, force: true });
  });
  return { host, runtime: await host.start() };
}

await test("live GM Document preserves held A, publishes useful B and releases each original native owner", async (context) => {
  const { host, runtime } = await hostFor(context);
  const first = await runtime.invoke({ title: "Before replacement", expectedRevision: 0 });
  assert.deepEqual(first, {
    status: "returned",
    generationId: "A",
    value: { status: "saved", document: { title: "Before replacement", revision: 1 } },
  });
  const a = host.owners.get("A");
  assert.ok(a);
  const held = runtime.invoke({ title: "Held A", expectedRevision: 1 });
  await host.entered.promise;
  const update = started(
    runtime.startUpdate({ attemptId: "replace-with-b", candidate: documentCandidate("B") }),
  );
  // Completion includes predecessor retirement: observe publication before releasing A.
  assert.equal((await update.firstPublication).status, "committed");
  assert.equal(host.native.observeHead().generationId, "B");
  const next = await runtime.invoke({ title: "Written by B", expectedRevision: 1 });
  assert.deepEqual(next, {
    status: "returned",
    generationId: "B",
    value: { status: "saved", document: { title: "Written by B", revision: 2 } },
  });
  assert.equal(isOwnerOpen(a), true);
  assert.deepEqual(host.released, []);
  assert.equal(update.inspect().settled, false);
  host.resume.resolve();
  assert.deepEqual(await held, {
    status: "returned",
    generationId: "A",
    value: { status: "conflict", actualRevision: 2 },
  });
  assert.equal((await update.completion).publication.status, "committed");
  assert.equal(isOwnerOpen(a), false);
  const b = host.owners.get("B");
  assert.ok(b);
  assert.equal(isOwnerOpen(b), true);
  assert.deepEqual(host.released, ["A"]);
  assert.deepEqual(host.invoked, ["A", "A", "B"]);
  assert.deepEqual(await host.store.load(), {
    status: "found",
    document: { title: "Written by B", revision: 2 },
  });

  // A further replacement catches cleanup accidentally bound to the latest owner.
  const successor = started(
    runtime.startUpdate({ attemptId: "replace-with-c", candidate: documentCandidate("C") }),
  );
  assert.equal((await successor.completion).publication.status, "committed");
  const c = host.owners.get("C");
  assert.ok(c);
  assert.equal(isOwnerOpen(b), false);
  assert.equal(isOwnerOpen(c), true);
  assert.equal(
    (await runtime.invoke({ title: "Written by C", expectedRevision: 2 })).status,
    "returned",
  );
  const closing = runtime.close();
  assert.equal(runtime.close(), closing);
  assert.deepEqual(await runtime.invoke({ title: "After close", expectedRevision: 3 }), {
    status: "refused",
    reason: "boundary-closed",
  });
  assert.deepEqual(
    runtime.startUpdate({ attemptId: "after-close", candidate: documentCandidate("D") }),
    {
      status: "refused",
      reason: "closed",
    },
  );
  assert.equal((await closing).complete, true);
  assert.equal(runtime.inspect().ownershipReleased, true);
  assert.equal(isOwnerOpen(c), false);
  assert.deepEqual(host.released, ["A", "B", "C"]);
  assert.deepEqual(await host.store.load(), {
    status: "found",
    document: { title: "Written by C", revision: 3 },
  });
});

await test("incompatible candidates never acquire; failed preparation closes its captured owner and A stays useful", async (context) => {
  const { host, runtime } = await hostFor(context);
  const incompatible = started(
    runtime.startUpdate({
      attemptId: "wrong-contract",
      candidate: documentCandidate("B", "2"),
    }),
  );
  assert.equal((await incompatible.firstPublication).status, "not-requested");
  const rejected = await incompatible.completion;
  assert.deepEqual(rejected.planning, {
    status: "refused",
    reason: "unsupported-document-contract",
  });
  assert.equal(rejected.preparation.status, "not-started");
  assert.deepEqual([...host.owners.keys()], ["A"]);
  const failed = started(
    runtime.startUpdate({ attemptId: "broken-provider", candidate: documentCandidate("broken") }),
  );
  const failure = await failed.completion;
  assert.equal(failure.preparation.status, "failed");
  assert.equal(failure.publication.status, "not-requested");
  const broken = host.owners.get("broken");
  assert.ok(broken);
  assert.equal(isOwnerOpen(broken), false);
  assert.deepEqual(host.released, ["broken"]);
  assert.deepEqual(await runtime.invoke({ title: "Still A", expectedRevision: 0 }), {
    status: "returned",
    generationId: "A",
    value: { status: "saved", document: { title: "Still A", revision: 1 } },
  });
});

await test("failed runtime construction leaves the initial native owner with its Host", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "starter-live-construction-"));
  const host = createLiveDocumentHost(directory);
  context.after(async () => {
    await host.close();
    await rm(directory, { recursive: true, force: true });
  });
  const opening = host.start();
  const baseline = host.native.authority.read();
  const publication = await host.native.authority.publish({
    domainId: baseline.domainId,
    attemptId: "changed-during-initial-preparation",
    expectedHead: baseline.head,
    basis: baseline.basis,
    candidate: documentCandidate("B"),
  });
  assert.equal(publication.status, "committed");
  await assert.rejects(opening, TypeError);
  const original = host.owners.get("A");
  assert.ok(original);
  assert.equal(isOwnerOpen(original), true);
  assert.deepEqual(host.released, []);
  await host.close();
  assert.equal(isOwnerOpen(original), false);
  assert.deepEqual(host.released, ["A"]);
});

await test("lost publication acknowledgement reconciles the original attempt without rewriting its first observation", async (context) => {
  const { host, runtime } = await hostFor(context);
  host.native.loseAcknowledgement();
  const request = { attemptId: "lost-reply", candidate: documentCandidate("B") };
  const update = started(runtime.startUpdate(request));
  try {
    const firstPublication = await update.firstPublication;
    assert.deepEqual(firstPublication, { status: "unknown" });
    assert.equal(host.native.observeHead().generationId, "B");
    assert.equal((await update.reconcile()).publication.status, "committed");
    assert.equal(await update.firstPublication, firstPublication);
    const replay = started(runtime.startUpdate(request));
    assert.equal(replay, update);
    assert.deepEqual(await runtime.invoke({ title: "Reconciled B", expectedRevision: 0 }), {
      status: "returned",
      generationId: "B",
      value: { status: "saved", document: { title: "Reconciled B", revision: 1 } },
    });
    assert.equal((await update.completion).publication.status, "committed");
  } finally {
    // Even a failed assertion must resolve this real receipt before Host shutdown.
    await update.reconcile();
  }
});

for (const law of authorityContractCases((name) => ({
  ...createLiveAuthority(`starter/authority-law/${name}`),
  candidate: documentCandidate("B"),
  successor: documentCandidate("C"),
}))) {
  await test(`Document Host authority law: ${law.name}`, law.run);
}
