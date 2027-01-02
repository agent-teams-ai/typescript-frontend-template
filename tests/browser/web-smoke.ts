import assert from "node:assert/strict";
import type { Page } from "playwright";
import { runBrowserSmoke, type SmokeContext } from "./browser-run.ts";
import {
  appearanceButton,
  brandButton,
  checkAllThemeInputs,
  checkContrastNegativeControl,
} from "./theme-contrast.ts";
import { inputBrands, inputColor, inputDefault } from "../support/theme-inputs.ts";
import { serveFiles } from "./web-host.ts";
import { checkStyleOwnership } from "./style-ownership.ts";

/** An IME confirmation never saves. Only Chromium lets automation drive a real composition. */
async function confirmComposition(page: Page): Promise<void> {
  const ime = await page.context().newCDPSession(page);
  await ime.send("Input.imeSetComposition", {
    text: "日本",
    selectionStart: 2,
    selectionEnd: 2,
  });
  await ime.send("Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 229,
  });
  await ime.send("Input.insertText", { text: "日本語" });
  await ime.detach();
}

/** Enter saves once and a repeated Enter is ignored. */
async function submitWithEnter({ page, engine }: SmokeContext): Promise<void> {
  const title = page.getByTestId("document-title");
  const revision = page.getByTestId("document-revision");
  await title.fill("");
  if (engine === "chromium") {
    await confirmComposition(page);
  } else {
    await title.fill("日本語");
  }
  assert.equal(await title.inputValue(), "日本語");
  assert.match(await revision.innerText(), /Revision 2/, "composition Enter must not save");
  await title.evaluate((element) => {
    for (let press = 0; press < 2; press++) {
      element.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    }
  });
  await revision.filter({ hasText: "Revision 3" }).waitFor();
  await page.keyboard.press("Enter");
  assert.match(await revision.innerText(), /Revision 3/, "unchanged Enter must not save");
  assert.equal(await page.getByRole("alert").count(), 0, "repeated Enter must not conflict");
  assert.equal(
    await title.evaluate((element) => element === document.activeElement),
    true,
    "saving with Enter keeps focus in the field",
  );
}

const spa = await serveFiles(new URL("../../apps/universal/dist/single/", import.meta.url), {
  documents: () => ["index.html"],
});
await runBrowserSmoke(
  "desktop edit/save/validation/themes, Enter/IME, Back and mobile save/layout",
  spa,
  async (context) => {
    const { browser, page, origin } = context;
    const response = await page.goto(origin, { waitUntil: "networkidle" });
    assert.equal(response?.status(), 200);
    const title = page.getByTestId("document-title");
    const preview = page.getByTestId("document-preview");
    const revision = page.getByTestId("document-revision");
    const save = page.getByTestId("save-document");
    await title.waitFor({ state: "visible" });
    await page.getByText("Live replacement is disabled for this build.").waitFor();
    await checkStyleOwnership(page);
    const heading = await page.getByText("Give your ideas a name.").boundingBox();
    assert.ok(heading !== null && heading.height < 100, "the heading keeps its line height");
    await title.fill("A fresh perspective");
    await preview.filter({ hasText: "A fresh perspective" }).waitFor();
    await save.click();
    await revision.filter({ hasText: "Revision 1" }).waitFor();
    assert.equal(await save.isDisabled(), true, "unchanged document must not save twice");
    await title.fill("A second perspective");
    await save.click();
    await revision.filter({ hasText: "Revision 2" }).waitFor();
    await submitWithEnter(context);
    await title.fill("");
    await save.click();
    await page.getByRole("alert").filter({ hasText: "Enter a valid document title." }).waitFor();
    assert.equal(await title.getAttribute("aria-invalid"), "true");
    assert.equal(
      await title.evaluate((element) => element === document.activeElement),
      true,
      "a refused title gets focus back",
    );
    const selectedBrand = inputBrands.at(-1) ?? inputDefault;
    const brand = brandButton(page, selectedBrand);
    const dark = appearanceButton(page, "Dark");
    // Both clicks land before React renders again, and neither choice may be lost.
    const darkButton = await dark.elementHandle();
    await brand.evaluate((element: HTMLElement, second) => {
      element.click();
      (second as HTMLElement).click();
    }, darkButton);
    await page
      .getByTestId("appearance-options")
      .locator('button[aria-pressed="true"]', { hasText: "Dark" })
      .waitFor();
    const colorAfter = await preview.evaluate((e) => getComputedStyle(e).color);
    assert.equal(
      colorAfter,
      inputColor(selectedBrand, "Dark"),
      "selected raw palette colors apply",
    );
    assert.equal(
      (await brand.getAttribute("aria-selected")) ?? (await brand.getAttribute("aria-pressed")),
      "true",
      "brand selection",
    );
    assert.equal(
      (await dark.getAttribute("aria-selected")) ?? (await dark.getAttribute("aria-pressed")),
      "true",
      "dark selection",
    );
    await checkAllThemeInputs(page);
    await checkContrastNegativeControl(page);
    await brandButton(page, selectedBrand).click();
    await title.fill("A draft across routes");
    await page.getByRole("link", { name: "Appearance settings" }).click();
    await page.getByText("Appearance", { exact: true }).waitFor();
    assert.equal(await brandButton(page, selectedBrand).getAttribute("aria-pressed"), "true");
    const appearanceDark = appearanceButton(page, "Dark");
    await appearanceDark.focus();
    await page.keyboard.press("Space");
    assert.equal(
      await appearanceDark.evaluate((element) => element === document.activeElement),
      true,
      "theme control retains focus",
    );
    await page.getByRole("button", { name: "Back to document" }).click();
    assert.equal(await title.inputValue(), "A draft across routes");
    assert.match(await revision.innerText(), /Revision 3/);
    assert.equal(await brandButton(page, selectedBrand).getAttribute("aria-pressed"), "true");
    await page.getByRole("link", { name: "Appearance settings" }).click();
    await page.getByText("Appearance", { exact: true }).waitFor();
    await page.goBack();
    await title.waitFor({ state: "visible" });
    assert.equal(await title.inputValue(), "A draft across routes", "browser Back keeps the draft");
    assert.match(await revision.innerText(), /Revision 3/);
    const missing = await page.request.get(`${origin}/missing-asset.js`);
    assert.equal(missing.status(), 404);
    const other = await browser.newPage();
    try {
      await other.goto(`${origin}/appearance`, { waitUntil: "networkidle" });
      await other.reload({ waitUntil: "networkidle" });
      await other.getByRole("button", { name: "Back to document" }).click();
      assert.equal(await other.getByTestId("document-title").inputValue(), "");
      assert.match(await other.getByTestId("document-revision").innerText(), /Revision 0/);
      assert.equal(await title.inputValue(), "A draft across routes");
    } finally {
      await other.close();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await title.fill("Mobile document");
    await save.click();
    await revision.filter({ hasText: "Revision 4" }).waitFor();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    assert.equal(overflow, false, "mobile horizontal overflow");
  },
);
