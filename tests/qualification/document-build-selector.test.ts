import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const directory = path.resolve(fileURLToPath(new URL("../../apps/universal/", import.meta.url)));
const source = await readFile(
  new URL("../../apps/universal/metro.config.cjs", import.meta.url),
  "utf8",
);
type Resolver = (
  context: {
    originModulePath: string;
    resolveRequest: (_context: unknown, name: string, platform: string) => string;
  },
  name: string,
  platform: string,
) => string;
function resolver(mode?: string, identity = { channel: "development" }): Resolver {
  const module = { exports: { resolver: { resolveRequest: undefined as Resolver | undefined } } };
  const context = {
    module,
    __dirname: directory,
    process: { env: mode === undefined ? {} : { DOCUMENT_WEB_BUILD: mode } },
    require: (name: string) => {
      if (name === "node:path") {
        return path;
      }
      if (name === "node:fs") {
        return { readFileSync: () => JSON.stringify(identity) };
      }
      return { getDefaultConfig: () => ({ resolver: {} }) };
    },
  };
  runInNewContext(source, context);
  assert.ok(module.exports.resolver.resolveRequest);
  return module.exports.resolver.resolveRequest;
}
void test("only explicit web-on redirects the layout and native remains default", () => {
  const ctx = {
    originModulePath: path.join(directory, "app/_layout.tsx"),
    resolveRequest: (_ctx: unknown, name: string) => name,
  };
  const name = "../composition/createDocumentApi";
  assert.equal(resolver()(ctx, name, "web"), name);
  assert.equal(resolver("off")(ctx, name, "web"), name);
  assert.equal(resolver("web-on")(ctx, name, "ios"), name);
  assert.equal(resolver("web-on")(ctx, name, "android"), name);
  assert.equal(resolver("web-on")({ ...ctx, originModulePath: "/other.tsx" }, name, "web"), name);
  assert.equal(
    resolver("web-on")(ctx, name, "web"),
    path.join(directory, "composition/createDocumentApiLive.web.ts"),
  );
  assert.equal(
    resolver("web-on")(ctx, "../composition/DocumentStartupPolicy", "web"),
    path.join(directory, "composition/DocumentStartupPolicyLive.web.ts"),
  );
  assert.throws(() => resolver("unknown"), /Unsupported DOCUMENT_WEB_BUILD/u);
});

void test("preview and stable reject live build but leave static output unchanged", () => {
  const ctx = {
    originModulePath: path.join(directory, "app/_layout.tsx"),
    resolveRequest: (_ctx: unknown, name: string) => name,
  };
  for (const channel of ["preview", "stable"]) {
    const live = resolver("web-on", { channel });
    assert.equal(
      live(ctx, "../composition/createDocumentApi", "ios"),
      "../composition/createDocumentApi",
    );
    assert.equal(
      live(ctx, "../composition/createDocumentApi", "android"),
      "../composition/createDocumentApi",
    );
    assert.throws(() => live(ctx, "../composition/createDocumentApi", "web"), {
      code: "DOCUMENT_LIVE_CHANNEL_DISABLED",
    });
    assert.equal(live(ctx, "some-unrelated-module", "web"), "some-unrelated-module");
    assert.throws(() => live(ctx, "../composition/DocumentStartupPolicy", "web"), {
      code: "DOCUMENT_LIVE_CHANNEL_DISABLED",
    });
    assert.equal(
      resolver("off", { channel })(ctx, "../composition/createDocumentApi", "web"),
      "../composition/createDocumentApi",
    );
  }
});

void test("an existing resolver observes channel changes before each selected web entry", () => {
  const identity = { channel: "development" };
  const live = resolver("web-on", identity);
  const ctx = {
    originModulePath: path.join(directory, "app/_layout.tsx"),
    resolveRequest: (_ctx: unknown, name: string) => name,
  };
  const name = "../composition/createDocumentApi";
  assert.equal(
    live(ctx, name, "web"),
    path.join(directory, "composition/createDocumentApiLive.web.ts"),
  );
  for (const channel of ["preview", "stable"]) {
    identity.channel = channel;
    assert.throws(() => live(ctx, name, "web"), { code: "DOCUMENT_LIVE_CHANNEL_DISABLED" });
    assert.throws(() => live(ctx, "../composition/DocumentStartupPolicy", "web"), {
      code: "DOCUMENT_LIVE_CHANNEL_DISABLED",
    });
    assert.equal(live(ctx, name, "ios"), name);
    assert.equal(live(ctx, name, "android"), name);
  }
});
