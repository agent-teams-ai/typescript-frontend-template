import assert from "node:assert/strict";
import { readFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { _electron as electron } from "playwright";
import { documentIdentity } from "@starter/document-gm-contracts";
import { repositoryRoot } from "../../scripts/command.ts";
import { readProductIdentity } from "../../scripts/desktop/product-identity.ts";
import { selectDesktopTarget } from "./desktop-target.ts";

/** Real product Host and UI on a disposable hosted profile; no TEST loader is injected. */
async function run(): Promise<void> {
  assert.equal(process.env["FRONTEND_SYNTHETIC_DESKTOP_LIVE"], "1");
  const identity = await readProductIdentity();
  assert.equal(identity.id, "test-desktop-live");
  assert.equal(identity.channel, "development");
  const insideTemp = relative(await realpath(tmpdir()), await realpath(repositoryRoot));
  assert.ok(
    insideTemp !== "" &&
      insideTemp !== ".." &&
      !insideTemp.startsWith(`..${sep}`) &&
      !isAbsolute(insideTemp),
  );
  // The hosted fixture patches only its own compiled host to keep Chromium data
  // in the disposable copy. Refuse to launch any other build.
  const compiledHost = join(repositoryRoot, "apps/desktop/dist/main.js");
  const host = await readFile(compiledHost, "utf8");
  const profilePaths = [
    ...host.matchAll(/path\.join\(("(?:\\.|[^"\\])*"),\s*"frontend-products"/gu),
  ];
  assert.equal(profilePaths.length, 1, "compiled fixture must have one profile root");
  const profilePath = profilePaths[0]?.[1];
  assert.ok(profilePath !== undefined, "compiled fixture must have one isolated profile root");
  const dataRoot: unknown = JSON.parse(profilePath);
  assert.ok(typeof dataRoot === "string");
  assert.equal(basename(dataRoot), ".desktop-live-test-profile");
  assert.equal(await realpath(dirname(dataRoot)), await realpath(repositoryRoot));
  assert.ok(!host.includes('app.getPath("appData"),'));
  assert.ok(host.includes('app.on("frontend-synthetic-open-window",'));
  const app = await electron.launch(await selectDesktopTarget());
  try {
    const page = await app.firstWindow();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.getByText("Local journal identity:", { exact: false }).waitFor();
    assert.equal(page.url(), "app://local/");
    const persisted = await page.evaluate(() => navigator.storage.persisted());
    if (!persisted) {
      await page.getByRole("button", { name: "Open existing journal", exact: true }).click();
      await page.getByText("Persistent browser storage is required", { exact: false }).waitFor();
      await page.getByRole("button", { name: "Request persistent storage", exact: true }).click();
      await page.getByText("Persistent storage is available", { exact: false }).waitFor();
    }
    assert.equal(await page.evaluate(() => navigator.storage.persisted()), true);
    await page.getByRole("button", { name: "Open existing journal", exact: true }).click();
    await page.getByText("No existing journal was found.", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Create local journal", exact: true }).click();
    const title = page.getByTestId("document-title");
    await title.waitFor({ state: "visible" });
    await title.fill("Desktop saved");
    await page.getByTestId("save-document").click();
    await page.getByTestId("document-revision").filter({ hasText: "Revision 1" }).waitFor();
    const secondWindow = app.waitForEvent("window");
    await app.evaluate(({ app: mainApp }) => {
      mainApp.emit("frontend-synthetic-open-window");
    });
    const second = await secondWindow;
    try {
      await second.getByText("Local journal identity:", { exact: false }).waitFor();
      await second.getByRole("button", { name: "Open existing journal", exact: true }).click();
      await second.getByText("Another tab owns this journal.", { exact: false }).waitFor();
      assert.equal(await title.inputValue(), "Desktop saved");
    } finally {
      await second.close();
    }
    await title.fill("Unsaved desktop draft");
    await page.getByRole("button", { name: "Apply approved Document update", exact: true }).click();
    await page
      .getByTestId("document-update-status")
      .filter({ hasText: "Update committed and settled; receipt confirmed." })
      .waitFor();
    assert.equal(await title.inputValue(), "Unsaved desktop draft");
    assert.equal(
      await page.getByTestId("document-update-current").innerText(),
      `${documentIdentity.productNamespace}/document/update-v2`,
    );
    await page.getByRole("button", { name: "Apply approved Document update", exact: true }).click();
    await page
      .getByTestId("document-update-status")
      .filter({ hasText: "Update refused: already-active." })
      .waitFor();
    assert.equal(await title.inputValue(), "Unsaved desktop draft");
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }

  const reopened = await electron.launch(await selectDesktopTarget());
  try {
    const page = await reopened.firstWindow();
    await page.getByText("Local journal identity:", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Open existing journal", exact: true }).click();
    const title = page.getByTestId("document-title");
    await title.waitFor({ state: "visible" });
    assert.equal(
      await title.inputValue(),
      "",
      "the example Document store is intentionally in memory",
    );
    assert.equal(
      await page.getByTestId("document-update-current").innerText(),
      `${documentIdentity.productNamespace}/document/update-v2`,
      "the journal retained the selected update across a clean restart",
    );
    await title.fill("Desktop rollback draft");
    await page.getByRole("button", { name: "Roll back Document update", exact: true }).click();
    await page
      .getByTestId("document-update-status")
      .filter({ hasText: "Update committed and settled; receipt confirmed." })
      .waitFor();
    await page
      .getByTestId("document-update-adoption")
      .filter({ hasText: "Generation answered read: generation/" })
      .waitFor();
    assert.equal(await title.inputValue(), "Desktop rollback draft");
    assert.equal(
      await page.getByTestId("document-update-current").innerText(),
      `${documentIdentity.productNamespace}/document/initial-v1`,
    );
    await page.getByTestId("save-document").click();
    await page.getByTestId("document-revision").filter({ hasText: "Revision 1" }).waitFor();
    assert.equal(await title.inputValue(), "Desktop rollback draft");
  } finally {
    await reopened.close();
  }

  const rolledBack = await electron.launch(await selectDesktopTarget());
  try {
    const page = await rolledBack.firstWindow();
    await page.getByRole("button", { name: "Open existing journal", exact: true }).click();
    await page.getByTestId("document-title").waitFor({ state: "visible" });
    assert.equal(
      await page.getByTestId("document-update-current").innerText(),
      `${documentIdentity.productNamespace}/document/initial-v1`,
      "the journal retained the rollback across a clean restart",
    );
  } finally {
    await rolledBack.close();
  }
}

await run();
console.log("PASS: product desktop live update and journal reopen");
