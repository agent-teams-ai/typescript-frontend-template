import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";
import { documentIdentity } from "@starter/document-gm-contracts";
import { sourceMapReferencesLiveHost } from "../../scripts/desktop/export-source-map.ts";
import { runBrowserSmoke } from "./browser-run.ts";
import { serveFiles } from "./web-host.ts";

async function checkJournalNamespace(page: Page, namespace: string | null): Promise<void> {
  if (namespace !== null) {
    await page.getByText(namespace, { exact: false }).waitFor();
  }
}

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
const host = await serveFiles(pathToFileURL(`${output}/`), {
  documents: () => ["index.html"],
  next: (request, response) => {
    // Chromium requests an optional favicon even when the export does not declare one.
    // Only that request gets an empty response; missing application assets still fail.
    response.writeHead(request.url === "/favicon.ico" ? 204 : 404).end();
    return Promise.resolve();
  },
});
await runBrowserSmoke("product web live explicit create/open", host, async ({ origin }) => {
  // Incognito contexts cannot make storage persistent. Use a disposable real profile.
  const context = await chromium.launchPersistentContext(
    await mkdtemp(join(tmpdir(), "frontend-live-profile-")),
    { channel: "chromium", headless: true },
  );
  const page = context.pages()[0] ?? (await context.newPage());
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      errors.push(`HTTP ${response.status()}: ${response.url()}`);
    }
  });
  try {
    await page.goto(origin);
    await page.getByText("Local journal identity:", { exact: false }).waitFor();
    await checkJournalNamespace(page, documentIdentity.journalId);
    await page.getByRole("button", { name: "Open existing journal", exact: true }).click();
    await page.getByText("Persistent browser storage is required", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Request persistent storage", exact: true }).click();
    await page
      .getByText("The browser did not grant persistent storage", { exact: false })
      .waitFor();
    assert.equal(await page.evaluate(() => navigator.storage.persisted()), false);

    // Qualify an engaged profile separately: set the disposable origin's score through
    // Chromium's own diagnostic page. This does not override StorageManager results.
    const engagement = await context.newPage();
    await engagement.goto("chrome://site-engagement/");
    await engagement.locator(".origin-input").fill(origin);
    await engagement.locator(".base-score-input").last().fill("90");
    await engagement.locator(".add-origin-button").click();
    await engagement.waitForFunction((site) => {
      const root = document.querySelector("site-engagement-app")?.shadowRoot;
      return [...(root?.querySelectorAll("tr") ?? [])].some((row) => {
        const input = row.querySelector<HTMLInputElement>(".base-score-input");
        return row.textContent.includes(site) && Number(input?.value) >= 89;
      });
    }, origin);
    await engagement.close();
    await page.getByRole("button", { name: "Request persistent storage", exact: true }).click();
    await page.getByText("Persistent storage is available", { exact: false }).waitFor();
    assert.equal(await page.evaluate(() => navigator.storage.persisted()), true);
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
    const adoption = page.getByTestId("document-update-adoption");
    await adoption.filter({ hasText: "Generation answered read: generation/" }).waitFor();
    const updatedGeneration = await adoption.innerText();
    assert.equal(await title.inputValue(), pending);
    await page.getByRole("link", { name: "Appearance settings" }).click();
    await page.getByText("Appearance", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Back to document" }).click();
    await title.waitFor({ state: "visible" });
    assert.equal(await title.inputValue(), pending, "navigation preserves the live draft");
    assert.equal(
      await page.getByTestId("document-update-current").innerText(),
      `${documentIdentity.productNamespace}/document/update-v2`,
      "navigation retains the active generation",
    );
    await page.getByRole("button", { name: "Apply approved Document update", exact: true }).click();
    await status.filter({ hasText: "Update refused: already-active." }).waitFor();
    assert.equal(await title.inputValue(), pending, "a refused update preserves the draft");
    await page.getByTestId("document-revision").filter({ hasText: "Revision 1" }).waitFor();
    await page.getByTestId("save-document").click();
    await page.getByTestId("document-revision").filter({ hasText: "Revision 2" }).waitFor();
    assert.equal(await title.inputValue(), pending);
    assert.equal(
      await page.getByTestId("document-update-current").innerText(),
      `${documentIdentity.productNamespace}/document/update-v2`,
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
    await adoption.filter({ hasText: "Generation answered read: generation/" }).waitFor();
    assert.notEqual(await adoption.innerText(), updatedGeneration);
    assert.equal(await title.inputValue(), rollbackDraft);
    assert.equal(
      await page.getByTestId("document-update-current").innerText(),
      `${documentIdentity.productNamespace}/document/initial-v1`,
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
    assert.deepEqual(errors, [], "browser errors");
  } finally {
    await context.close();
  }
});
