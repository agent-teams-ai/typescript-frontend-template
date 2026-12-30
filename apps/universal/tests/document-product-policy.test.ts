import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDocumentProductPolicy,
  DocumentLiveChannelDisabledError,
} from "../composition/DocumentProductPolicy.ts";

void test("product identity is stable and the initial allowlist rejects a TEST or changed candidate", () => {
  const policy = createDocumentProductPolicy("example-product", "development", {
    id: "document",
    revision: "1",
  });
  const same = createDocumentProductPolicy("example-product", "development", {
    id: "document",
    revision: "1",
  });
  assert.equal(policy.databaseName, same.databaseName);
  assert.equal(policy.domainId, same.domainId);
  assert.equal(policy.incarnation, same.incarnation);
  assert.notEqual(
    policy.databaseName,
    createDocumentProductPolicy("other-product", "development", { id: "document", revision: "1" })
      .databaseName,
  );
  assert.ok(policy.admitInitial(policy.initial));
  assert.ok(policy.admitted(policy.initial));
  assert.ok(
    policy.admitted({
      ...policy.initial,
      generationId: "generation/domain/1",
      closureId: policy.updateClosure,
    }),
  );
  assert.ok(policy.admitted({ ...policy.initial, generationId: "generation/domain/2" }));
  assert.equal(
    policy.admitInitial({
      ...policy.initial,
      generationId: "generation/domain/1",
      closureId: policy.updateClosure,
    }),
    false,
  );
  assert.equal(policy.admitted({ ...policy.initial, closureId: "test/document/b" }), false);
  assert.equal(policy.admitted({ ...policy.initial, generationId: "unapproved-other" }), false);
  assert.equal(
    policy.admitted({ ...policy.initial, contract: { ...policy.initial.contract, revision: "2" } }),
    false,
  );
  assert.throws(() =>
    createDocumentProductPolicy("../invalid", "stable", { id: "document", revision: "1" }),
  );
});

void test("preview and stable fail closed for experimental live policy", () => {
  for (const channel of ["preview", "stable"]) {
    assert.throws(
      () =>
        createDocumentProductPolicy("example-product", channel, { id: "document", revision: "1" }),
      (error: unknown) =>
        error instanceof DocumentLiveChannelDisabledError &&
        error.code === "document.live-channel-disabled",
    );
  }
});
