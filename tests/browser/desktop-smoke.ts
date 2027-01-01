import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { _electron as electron } from "playwright";
import { resolvePackagedDesktopResource, selectDesktopTarget } from "./desktop-target.ts";
import { assertPackagedDesktopResources } from "./desktop-resource-check.ts";
import { assertStyleOwner } from "./style-ownership.ts";

const output = process.argv[2];
const target = output === undefined ? "development" : "packaged";
if (output !== undefined) {
  await assertPackagedDesktopResources(await resolvePackagedDesktopResource(output));
}
const app = await electron.launch(await selectDesktopTarget(output));
try {
  assert.equal(await app.evaluate((host) => host.app.isPackaged), target === "packaged");
  assert.equal(await app.evaluate((host) => host.app.commandLine.hasSwitch("no-sandbox")), false);
  const page = await app.firstWindow();
  await page.waitForLoadState("networkidle");
  const problems: string[] = [];
  const takeProblems = () => problems.splice(0);
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" || message.text().includes("Content Security Policy")) {
      problems.push(`console: ${message.text()}`);
    }
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      console.error(`CSP ${event.effectiveDirective}: ${event.blockedURI} ${event.sample}`);
    });
  });

  // Reload after the listeners exist, so the first render is observed as well.
  await page.reload({ waitUntil: "networkidle" });
  await assertStyleOwner(page);
  assert.equal(page.url(), "app://local/");
  const storageCapabilities = await page.evaluate(async () => ({
    secureContext: window.isSecureContext,
    locks: typeof navigator.locks?.request === "function",
    persisted:
      typeof navigator.storage?.persisted === "function"
        ? await navigator.storage.persisted()
        : null,
    canRequestPersistence: typeof navigator.storage?.persist === "function",
  }));
  console.log(`Desktop origin storage: ${JSON.stringify(storageCapabilities)}`);
  if (process.env.FRONTEND_TEST_REQUEST_PERSISTENCE === "1") {
    const persistence = await page.evaluate(async () => {
      if (
        typeof navigator.storage?.persist !== "function" ||
        typeof navigator.storage.persisted !== "function"
      ) {
        return null;
      }
      const requested = await navigator.storage.persist();
      return { requested, persisted: await navigator.storage.persisted() };
    });
    console.log(`Desktop origin persistence request: ${JSON.stringify(persistence)}`);
  }
  // Inject the isolated TEST fixture into the actual renderer via automation.
  // This exercises its origin, IndexedDB and Web Locks, not production loading.
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("./lmu-fixture.ts", import.meta.url))],
    bundle: true,
    platform: "browser",
    format: "iife",
    target: "es2022",
    write: false,
  });
  const fixture = bundle.outputFiles[0];
  assert.ok(bundle.outputFiles.length === 1 && fixture !== undefined);
  await page.evaluate(fixture.text);
  const result = await page.evaluate(async () => {
    const probe = (globalThis as typeof globalThis & { frontendLmuProbe: Promise<string> })
      .frontendLmuProbe;
    return await Promise.race([
      probe,
      new Promise<never>((_resolve, reject) => {
        setTimeout(() => {
          reject(new Error("Desktop LMU probe did not settle"));
        }, 30_000);
      }),
    ]);
  });
  assert.equal(
    result,
    "A retained, B published, store preserved, original receipt recorded, lock released",
  );
  const title = page.getByRole("textbox", { name: "Document title" });
  await title.fill("Desktop document");
  await title.press("Enter");
  assert.deepEqual(takeProblems(), [], "first render policy errors");
  await page.getByTestId("document-revision").filter({ hasText: "Revision 1" }).waitFor();
  const preview = page.getByTestId("document-preview");
  const color = () => preview.evaluate((element) => getComputedStyle(element).color);
  const lightColor = await color();
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  assert.notEqual(await color(), lightColor, "theme styles apply under the local policy");

  // The policy report arrives after the insertion; wait for it so it cannot leak into later checks.
  const reported = page.waitForEvent("console", (message) => message.text().startsWith("CSP "));
  await page.evaluate(() => {
    const injected = document.createElement("style");
    injected.textContent = "body { visibility: hidden }";
    document.head.append(injected);
  });
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.body).visibility),
    "visible",
    "inline style text stays refused",
  );
  await reported;
  assert.ok(takeProblems().length > 0, "the refused style must be reported");

  await page.getByRole("link", { name: "Appearance settings" }).click();
  await page.waitForURL("app://local/appearance");
  await page.goBack();
  assert.equal(await title.inputValue(), "Desktop document");
  await page.goto("app://local/appearance", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Back to document" }).click();
  await title.waitFor({ state: "visible" });

  assert.equal(
    await page.evaluate(async () => (await fetch("/missing-asset.js")).status),
    404,
    "a lost asset is not replaced by the page",
  );
  assert.ok(takeProblems().every((problem) => problem.includes("404")));

  // Metro ships a browser process shim. Only a real Node process reports versions.
  const nodeAccess = await page.evaluate(() => "require" in window || "versions" in process);
  assert.equal(nodeAccess, false, "the renderer has no Node access");
  // Ask the host itself: automation keeps waiting for a navigation that the host cancels.
  const attempt = app.evaluate(
    ({ BrowserWindow }) =>
      new Promise((resolve) => {
        const contents = BrowserWindow.getAllWindows()[0]?.webContents;
        contents?.once("will-navigate", (event) => {
          setTimeout(() => {
            resolve({
              prevented: event.defaultPrevented,
              url: contents.getURL(),
              windows: BrowserWindow.getAllWindows().length,
            });
          }, 500);
        });
      }),
  );
  await page.evaluate(() => {
    window.open("https://example.invalid/");
    window.location.assign("https://example.invalid/");
  });
  assert.deepEqual(await attempt, { prevented: true, url: "app://local/", windows: 1 });
  assert.deepEqual(takeProblems(), [], "renderer and policy errors");
  console.log(`PASS (${target}): desktop routes, field name, theme, CSP and navigation policy`);
} finally {
  await app.close();
}
