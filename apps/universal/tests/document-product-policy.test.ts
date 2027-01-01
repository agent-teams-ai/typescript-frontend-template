import assert from "node:assert/strict";
import { test } from "node:test";
import {
  documentOriginAllowed,
  createDocumentProductPolicy,
  DocumentLiveChannelDisabledError,
} from "../composition/DocumentProductPolicy.ts";

void test("each live Host admits only its selected origin", () => {
  for (const href of ["https://example.com/", "http://localhost:8081/", "http://127.0.0.1:3000/"]) {
    assert.equal(documentOriginAllowed(href, "web"), true, href);
    assert.equal(documentOriginAllowed(href, "desktop"), false, href);
  }
  for (const href of ["app://local/", "app://local/appearance?view=1"]) {
    assert.equal(documentOriginAllowed(href, "desktop"), true, href);
    assert.equal(documentOriginAllowed(href, "web"), false, href);
  }
  for (const href of [
    "app://remote/",
    "app://local.example/",
    "app://local:42/",
    "app://user@local/",
    "file:///tmp/index.html",
    "http://example.com/",
    "https://user@example.com/",
    "not a URL",
  ]) {
    assert.equal(documentOriginAllowed(href, "desktop"), false, href);
    assert.equal(documentOriginAllowed(href, "web"), false, href);
  }
  assert.equal(documentOriginAllowed("app://local/", "unknown" as never), false);
});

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

void test("a generated journal identity keeps same-named projects separate", () => {
  const capability = { id: "document", revision: "1" };
  const first = createDocumentProductPolicy("same-name", "development", capability, "p-one");
  const repeated = createDocumentProductPolicy("same-name", "development", capability, "p-one");
  const other = createDocumentProductPolicy("same-name", "development", capability, "p-two");
  assert.equal(first.databaseName, repeated.databaseName);
  assert.equal(first.domainId, repeated.domainId);
  assert.notEqual(first.databaseName, other.databaseName);
  assert.notEqual(first.domainId, other.domainId);
  const renamedId = createDocumentProductPolicy("different-id", "development", capability, "p-one");
  assert.notEqual(first.databaseName, renamedId.databaseName);
  assert.notEqual(first.domainId, renamedId.domainId);
  const longest = createDocumentProductPolicy(
    `a${"b".repeat(62)}`,
    "development",
    capability,
    `p-${"f".repeat(24)}`,
  );
  assert.ok(Buffer.byteLength(longest.domainId, "utf8") <= 128);
  assert.ok(Buffer.byteLength(longest.incarnation, "utf8") <= 128);
  assert.throws(() =>
    createDocumentProductPolicy("same-name", "development", capability, "../bad"),
  );
});
