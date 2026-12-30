import assert from "node:assert/strict";
import { test } from "node:test";
import {
  openExperimentalDocumentBrowserHost,
  DocumentRetainedAdmissionError,
  requireRetainedAdmission,
  snapshotDocumentAttachment,
  type ExperimentalDocumentBrowserPolicy,
} from "../composition/DocumentBrowserHost.web.ts";

function policy(
  admitInitial: ExperimentalDocumentBrowserPolicy["admitInitial"],
): ExperimentalDocumentBrowserPolicy {
  return {
    authority: { databaseName: "test-policy" },
    bootstrap: "open",
    domain: {
      domainId: "test/domain",
      incarnation: "test/incarnation",
      initial: {
        generationId: "initial",
        closureId: "test/initial",
        contract: { id: "document", revision: "1" },
        profile: "cooperative-operation-v1",
      },
      history: { retention: "recent", maxAttempts: 8, maxBytes: 1024 },
    },
    admitInitial,
    admitRetained: () => true,
    attachment: {
      preparation: {
        open() {
          throw new Error("preparation must not run");
        },
      },
      compatibility: { check: () => ({ status: "refused", reason: "test" }) },
      limits: { maxAttempts: 1, maxCandidates: 1, maxRetainedPredecessors: 1, maxActiveWork: 1 },
    },
  };
}

void test("initial admission refusal occurs before authority acquisition", async () => {
  let observed = false;
  await assert.rejects(
    openExperimentalDocumentBrowserHost(
      policy((initial) => {
        observed = true;
        assert.ok(Object.isFrozen(initial) && Object.isFrozen(initial.contract));
        return false;
      }),
    ),
    /Initial Document generation must be admitted/u,
  );
  assert.equal(observed, true);
});

void test("invalid bootstrap is rejected before authority acquisition", async () => {
  const invalid = policy(() => {
    throw new Error("must not admit");
  });
  Reflect.set(invalid, "bootstrap", "unknown");
  await assert.rejects(
    openExperimentalDocumentBrowserHost(invalid),
    /Initial Document generation must be admitted/u,
  );
});

void test("truthy non-boolean initial admission is refused before acquisition", async () => {
  for (const result of [1, Promise.resolve(true)]) {
    const input = policy(() => true);
    Reflect.set(input, "admitInitial", () => result);
    await assert.rejects(
      openExperimentalDocumentBrowserHost(input),
      /Initial Document generation must be admitted/u,
    );
  }
});

void test("retained descriptor must be admitted and match the head before provider entry", () => {
  const initial = policy(() => true).domain.initial;
  let providerOpened = false;
  const openAfterAdmission = () => {
    providerOpened = true;
  };
  assert.throws(
    () => {
      requireRetainedAdmission(initial, initial.generationId, () => false);
      openAfterAdmission();
    },
    (error: unknown) =>
      error instanceof DocumentRetainedAdmissionError &&
      error.code === "document.retained-generation-not-admitted",
  );
  assert.equal(providerOpened, false);
  assert.throws(() => {
    requireRetainedAdmission(initial, "different", () => true);
  });
  const truthy = { admit: () => true };
  Reflect.set(truthy, "admit", () => Promise.resolve(true));
  assert.throws(() => {
    requireRetainedAdmission(initial, initial.generationId, truthy.admit);
  });
  assert.throws(() => {
    requireRetainedAdmission(initial, initial.generationId, () => {
      throw new Error("policy failed");
    });
  });
  requireRetainedAdmission(
    initial,
    initial.generationId,
    (snapshot) => Object.isFrozen(snapshot) && Object.isFrozen(snapshot.contract),
  );
});

void test("attachment snapshots method references and limits before an asynchronous open", () => {
  const input = policy(() => true).attachment;
  const snap = snapshotDocumentAttachment(input);
  Reflect.set(input.compatibility, "check", () => {
    throw new Error("mutated");
  });
  Reflect.set(input.preparation, "open", () => {
    throw new Error("mutated");
  });
  Reflect.set(input.limits, "maxAttempts", 99);
  assert.equal(snap.limits.maxAttempts, 1);
  assert.ok(Object.isFrozen(snap) && Object.isFrozen(snap.limits));
  assert.throws(
    () => Reflect.apply(snap.preparation.open, undefined, []),
    /preparation must not run/u,
  );
});

void test("unrelated TypeError has no retained admission identity", () => {
  assert.equal(new TypeError("unrelated") instanceof DocumentRetainedAdmissionError, false);
});
