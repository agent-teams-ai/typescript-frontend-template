import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sourceMapReferencesLiveHost } from "../../scripts/desktop/export-source-map.ts";
import { runBrowserSmoke } from "./browser-run.ts";
import { serveFiles } from "./web-host.ts";

const output = fileURLToPath(new URL("../../apps/universal/dist/live-web/", import.meta.url));
const maps: string[] = [];
async function visit(directory: string): Promise<void> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await visit(path);
    } else if (entry.isFile() && entry.name.endsWith(".map")) {
      maps.push(path);
    }
  }
}
function sourcePaths(value: unknown): string[] {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value));
  if ("sources" in value && Array.isArray(value.sources)) {
    return value.sources.filter((item: unknown): item is string => typeof item === "string");
  }
  assert.ok("sections" in value && Array.isArray(value.sections));
  return value.sections.flatMap((section: unknown) => {
    assert.ok(typeof section === "object" && section !== null && "map" in section);
    return sourcePaths(section.map);
  });
}
await visit(output);
assert.ok(maps.length > 0, "The on export must include source maps");
const paths: string[] = [];
let live = false;
for (const map of maps) {
  const value: unknown = JSON.parse(await readFile(map, "utf8"));
  const found = sourceMapReferencesLiveHost(value);
  live ||= found;
  paths.push(...sourcePaths(value));
}
assert.ok(
  live && paths.some((path) => path.includes("DocumentProductBrowser.web")),
  "The real on export must include product Host",
);
assert.ok(
  paths.some((path) => path.includes("DocumentProductEntryV2")),
  "The on export must contain the approved replacement entry",
);
assert.ok(
  !paths.some(
    (path) => path.includes("DocumentLiveTestHost") || path.includes("DocumentLiveTestEntryB"),
  ),
  "The product export must not contain TEST Host or entry",
);
const host = await serveFiles(pathToFileURL(`${output}/`), { documents: () => ["index.html"] });
await runBrowserSmoke("product web live explicit create/open", host, async ({ page, origin }) => {
  // Grant the real browser permission and request persistence before opening the journal.
  // This is a qualification precondition, not a substitute for the product consent flow.
  const cdp = await page.context().newCDPSession(page);
  const { targetInfo } = await cdp.send("Target.getTargetInfo");
  assert.ok(
    targetInfo.browserContextId !== undefined && targetInfo.browserContextId !== "",
    "A separate browser context is required",
  );
  await cdp.send("Browser.grantPermissions", {
    origin,
    permissions: ["durableStorage"],
    browserContextId: targetInfo.browserContextId,
  });
  await cdp.detach();
  await page.goto(origin);
  assert.equal(await page.evaluate(() => navigator.storage.persist()), true);
  assert.equal(await page.evaluate(() => navigator.storage.persisted()), true);
  await page.getByText("Local journal identity:", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Open existing journal", exact: true }).click();
  try {
    await page.getByText("No existing journal was found.", { exact: false }).waitFor();
  } catch (error) {
    console.error("Startup page after open:", await page.locator("body").innerText());
    throw error;
  }
  await page.getByRole("button", { name: "Create local journal", exact: true }).click();
  const title = page.getByTestId("document-title");
  await title.waitFor({ state: "visible" });
  const decomposed = "Cafe\u0301";
  await title.fill(decomposed);
  await page.getByTestId("save-document").click();
  await page.getByTestId("document-revision").filter({ hasText: "Revision 1" }).waitFor();
  assert.equal(await title.inputValue(), decomposed);
  const pending = "Draft Cafe\u0301";
  await title.fill(pending);
  await page.getByRole("button", { name: "Apply approved Document update", exact: true }).click();
  const status = page.getByTestId("document-update-status");
  await status.filter({ hasText: "Update committed and settled; receipt confirmed." }).waitFor();
  assert.equal(await title.inputValue(), pending);
  await page.getByTestId("save-document").click();
  await page.getByTestId("document-revision").filter({ hasText: "Revision 2" }).waitFor();
  assert.equal(await title.inputValue(), pending);
  assert.equal(
    await page.getByTestId("document-update-current").innerText(),
    "product/document/update-v2",
  );
  const firstAttempt = await page.getByTestId("document-update-attempt").innerText();
  const rollbackDraft = "Rollback e\u0301";
  await title.fill(rollbackDraft);
  await page.getByRole("button", { name: "Roll back Document update", exact: true }).click();
  await page.waitForFunction(
    (previous) =>
      document.querySelector('[data-testid="document-update-attempt"]')?.textContent !== previous,
    firstAttempt,
  );
  await status.filter({ hasText: "Update committed and settled; receipt confirmed." }).waitFor();
  assert.equal(await title.inputValue(), rollbackDraft);
  assert.equal(
    await page.getByTestId("document-update-current").innerText(),
    "product/document/initial-v1",
  );
  await page.getByTestId("save-document").click();
  await page.getByTestId("document-revision").filter({ hasText: "Revision 3" }).waitFor();
  assert.equal(await title.inputValue(), rollbackDraft);
  await page.reload();
  await page.getByRole("button", { name: "Open existing journal", exact: true }).click();
  await title.waitFor({ state: "visible" });
  await title.fill("Reopened live web");
  await page.getByTestId("save-document").click();
  await page.getByTestId("document-revision").filter({ hasText: "Revision 1" }).waitFor();
});
