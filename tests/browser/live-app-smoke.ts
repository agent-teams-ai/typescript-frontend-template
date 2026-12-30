import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { lstat, mkdtemp, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { repositoryRoot, runPnpm } from "../../scripts/command.ts";
import { assertCopyPath } from "../../scripts/copy-consumer.ts";
import { runBrowserSmoke } from "./browser-run.ts";
import { serveFiles } from "./web-host.ts";
import { testControls, testFactory, testLayout } from "./live-app-overlay.ts";
import { sourceMapReferencesLiveHost } from "./live-app-source-map.ts";

const timeoutMs = 1_200_000;
const source = await realpath(repositoryRoot);
const parent = await mkdtemp(join(await realpath(tmpdir()), "frontend-live-app-test-"));
const outside = relative(source, parent);
assert.ok(
  isAbsolute(outside) || outside.split(sep)[0] === "..",
  "TEST root must be outside the source",
);
const copy = join(parent, "copy");
const off = join(parent, "off");
const on = join(parent, "on");
const testId = `test-${randomUUID()}`;
const environment: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (value !== undefined && !key.startsWith("EXPO_PUBLIC_") && key !== "EXPO_NO_CLIENT_ENV_VARS") {
    environment[key] = value;
  }
}
Object.assign(environment, {
  EXPO_NO_DOTENV: "1",
  EXPO_OFFLINE: "1",
  EXPO_NO_TELEMETRY: "1",
  EXPO_WEB_OUTPUT: "single",
});
const run = (
  args: readonly string[],
  cwd: string,
  env: Readonly<Record<string, string>> = environment,
) => runPnpm(args, cwd, [0], { environment: env, timeoutMs });

/** The documented copier owns its clean synthetic destination and qualification. */
await run(["template:copy", "--", copy, "test-live-app", "@test-live/"], source);
const actualCopy = await realpath(copy);
assert.equal(actualCopy, copy, "TEST copy must not be a symlink");
const exportWeb = (output: string, env: Readonly<Record<string, string>>) =>
  run(
    [
      "--dir",
      "apps/universal",
      "exec",
      "expo",
      "export",
      "--platform",
      "web",
      "--output-dir",
      output,
      "--source-maps",
      "--max-workers",
      "2",
    ],
    copy,
    env,
  );
await exportWeb(off, environment);

const layout = join(copy, "apps/universal/app/_layout.tsx");
await assertCopyPath(copy, "apps/universal/app/_layout.tsx");
await assertCopyPath(copy, "apps/universal/composition", "directory");
assert.ok((await lstat(layout)).isFile(), "Synthetic layout must be a regular file");
const original = await readFile(layout, "utf8");
const overlay = testLayout(original);
const factory = testFactory(testId);
await writeFile(join(parent, "layout-before-overlay.txt"), original, { flag: "wx" });
await writeFile(join(copy, "apps/universal/composition/createDocumentApi.web.ts"), factory, {
  flag: "wx",
});
await writeFile(join(copy, "apps/universal/composition/LiveAppControls.tsx"), testControls, {
  flag: "wx",
});
await writeFile(layout, overlay);
const onEnvironment = { ...environment, EXPO_PUBLIC_DOCUMENT_TEST_LIVE: "1" };
await run(["--dir", "apps/universal", "typecheck"], copy, onEnvironment);
await exportWeb(on, onEnvironment);

async function sourceMapFiles(directory: string): Promise<string[]> {
  const output: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      output.push(...(await sourceMapFiles(path)));
    } else if (entry.isFile() && entry.name.endsWith(".map")) {
      output.push(path);
    }
  }
  return output;
}
async function referencesLiveHost(directory: string): Promise<boolean> {
  const maps = await sourceMapFiles(directory);
  assert.ok(maps.length > 0, "Expo export must supply actual source maps");
  let found = false;
  for (const map of maps) {
    const content: unknown = JSON.parse(await readFile(map, "utf8"));
    const referenced = sourceMapReferencesLiveHost(content);
    found ||= referenced;
  }
  return found;
}
assert.equal(
  await referencesLiveHost(off),
  false,
  "The default web export unexpectedly contains TEST Host/LMU",
);
assert.equal(
  await referencesLiveHost(on),
  true,
  "The on-build negative control did not include TEST Host/LMU",
);
const digest = createHash("sha256")
  .update(overlay)
  .update(factory)
  .update(testControls)
  .digest("hex");
process.stdout.write(
  `${JSON.stringify({ kind: "synthetic-live-app", copy, testId, overlaySha256: digest, off, on })}\n`,
);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function trace(text: string) {
  const value: unknown = JSON.parse(text);
  assert.ok(record(value) && record(value.a) && record(value.b));
  const { a, b } = value;
  assert.ok(
    typeof a.reads === "number" &&
      typeof a.writes === "number" &&
      typeof a.closeCalls === "number" &&
      typeof a.closed === "number",
  );
  assert.ok(
    typeof b.reads === "number" &&
      typeof b.writes === "number" &&
      typeof b.closeCalls === "number" &&
      typeof b.closed === "number" &&
      typeof b.finalizers === "number",
  );
  return {
    a: { reads: a.reads, writes: a.writes, closeCalls: a.closeCalls, closed: a.closed },
    b: {
      reads: b.reads,
      writes: b.writes,
      closeCalls: b.closeCalls,
      closed: b.closed,
      finalizers: b.finalizers,
    },
  };
}
const offHost = await serveFiles(pathToFileURL(`${off}/`), { documents: () => ["index.html"] });
await runBrowserSmoke("synthetic actual app default off", offHost, async ({ page, origin }) => {
  await page.goto(origin);
  await page.getByTestId("document-title").waitFor({ state: "visible" });
  assert.equal(await page.getByTestId("live-app-controls").count(), 0);
});
assert.notEqual(process.exitCode, 1, "The off build must pass before testing on");
const onHost = await serveFiles(pathToFileURL(`${on}/`), { documents: () => ["index.html"] });
await runBrowserSmoke(
  "synthetic actual app TEST on, swap, close and reopen",
  onHost,
  async ({ page, origin }) => {
    await page.goto(origin);
    const title = page.getByTestId("document-title");
    const revision = page.getByTestId("document-revision");
    const save = page.getByTestId("save-document");
    const phase = page.getByTestId("live-app-phase");
    const readTrace = async () => trace(await page.getByTestId("live-app-trace").innerText());
    await title.waitFor({ state: "visible" });
    await phase.filter({ hasText: "ready" }).waitFor();
    await title.fill("First saved");
    await save.click();
    await revision.filter({ hasText: "Revision 1" }).waitFor();
    await page.getByTestId("live-app-hold").click();
    await phase.filter({ hasText: "held" }).waitFor();
    const a = await readTrace();
    assert.ok(a.a.reads > 0 && a.a.closeCalls === 0 && a.b.writes === 0);
    await title.fill("Draft before update");
    await page.getByTestId("live-app-publish").click();
    await phase.filter({ hasText: "published" }).waitFor();
    assert.equal(await title.inputValue(), "Draft before update");
    await save.click();
    await revision.filter({ hasText: "Revision 2" }).waitFor();
    await page.getByTestId("live-app-refresh-trace").click();
    await page.locator('[data-testid="live-app-trace"][data-revision="1"]').waitFor();
    const b = await readTrace();
    assert.equal(b.b.writes, 1);
    assert.equal(b.a.closeCalls, 0);
    await title.fill("Draft kept after update");
    await page.getByTestId("live-app-release").click();
    await phase.filter({ hasText: "settled" }).waitFor();
    assert.equal(await title.inputValue(), "Draft kept after update");
    assert.match(await revision.innerText(), /Revision 2/u);
    const retired = await readTrace();
    assert.equal(retired.a.closeCalls, 1);
    assert.equal(retired.a.closed, 1);
    await page.getByTestId("live-app-refuse").click();
    await phase.filter({ hasText: "c-refused" }).waitFor();
    await page.getByTestId("live-app-stop").click();
    await phase.filter({ hasText: "closed" }).waitFor();
    const closed = await readTrace();
    assert.equal(closed.a.closeCalls, 1);
    assert.equal(closed.b.closeCalls, 1);
    assert.equal(closed.b.closed, 1);
    assert.equal(closed.b.finalizers, 1);
    await page.getByTestId("live-app-restart").click();
    await phase.filter({ hasText: "ready" }).waitFor();
    await page.getByTestId("live-app-receipt").click();
    await phase.filter({ hasText: "receipt-reopened" }).waitFor();
    const fresh = await readTrace();
    assert.equal(fresh.a.closeCalls, 0);
    assert.equal(fresh.b.finalizers, 0);
    await page.getByTestId("live-app-stop").click();
    await phase.filter({ hasText: "closed" }).waitFor();
    const reopenedClose = await readTrace();
    assert.equal(reopenedClose.b.closeCalls, 1);
    assert.equal(reopenedClose.b.finalizers, 1);
  },
);
