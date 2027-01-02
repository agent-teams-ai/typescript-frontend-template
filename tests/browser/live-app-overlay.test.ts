import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transform } from "esbuild";
import { testControls, testFactory, testLayout } from "./live-app-overlay.ts";

void test("synthetic overlay uses exact real layout anchors and emits parseable web-only sources", async () => {
  const layout = await readFile(
    new URL("../../apps/universal/app/_layout.tsx", import.meta.url),
    "utf8",
  );
  const changed = testLayout(layout);
  assert.notEqual(changed, layout);
  assert.match(changed, /createDocumentApi\.web/u);
  assert.match(changed, /<DocumentSession/u);
  assert.match(changed, /<LiveAppControls/u);
  await transform(changed, { loader: "tsx" });
  await transform(testFactory("test-123"), { loader: "ts" });
  await transform(testControls, { loader: "tsx" });
  assert.throws(() => testLayout(layout.replace("<DocumentSession", "<ChangedSession")));
  assert.throws(() =>
    testLayout(
      layout.replace(
        "setBound({ session, key: ++sessionKey.current });",
        "setChangedSession(session);",
      ),
    ),
  );
  assert.throws(() => testFactory("../outside"));
});
