import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { selectDocumentMetroModule } from "../metro-selector.ts";

const root = path.resolve(fileURLToPath(new URL("../", import.meta.url)));
const layout = path.join(root, "app/_layout.tsx");
const name = "../composition/createDocumentApi";
const policy = "../composition/DocumentStartupPolicy";
const selected = {
  [name]: path.join(root, "composition/createDocumentApiLive.web.ts"),
  [policy]: path.join(root, "composition/DocumentStartupPolicyLive.web.ts"),
};
void test("only explicit web-on redirects the layout and native remains default", () => {
  const input = {
    mode: "off" as const,
    platform: "web",
    origin: layout,
    moduleName: name,
    layout,
    selected,
    readChannel: () => "development",
  };
  assert.equal(selectDocumentMetroModule(input), name);
  assert.equal(
    selectDocumentMetroModule({ ...input, mode: "web-on", moduleName: "toString" }),
    "toString",
  );
  assert.equal(selectDocumentMetroModule({ ...input, mode: "web-on", platform: "ios" }), name);
  assert.equal(selectDocumentMetroModule({ ...input, mode: "web-on", platform: "android" }), name);
  assert.equal(selectDocumentMetroModule({ ...input, mode: "web-on", origin: "/other.tsx" }), name);
  assert.equal(selectDocumentMetroModule({ ...input, mode: "web-on" }), selected[name]);
  assert.equal(
    selectDocumentMetroModule({ ...input, mode: "web-on", moduleName: policy }),
    selected[policy],
  );
});
void test("each selected web entry rechecks channel while off and native do not", () => {
  let channel = "development";
  const input = {
    mode: "web-on" as const,
    platform: "web",
    origin: layout,
    moduleName: name,
    layout,
    selected,
    readChannel: () => channel,
  };
  assert.equal(selectDocumentMetroModule(input), selected[name]);
  for (const next of ["preview", "stable"]) {
    channel = next;
    assert.throws(() => selectDocumentMetroModule(input), {
      code: "DOCUMENT_LIVE_CHANNEL_DISABLED",
    });
    assert.throws(() => selectDocumentMetroModule({ ...input, moduleName: policy }), {
      code: "DOCUMENT_LIVE_CHANNEL_DISABLED",
    });
    assert.equal(selectDocumentMetroModule({ ...input, platform: "ios" }), name);
    assert.equal(selectDocumentMetroModule({ ...input, platform: "android" }), name);
    assert.equal(selectDocumentMetroModule({ ...input, mode: "off" }), name);
  }
});
