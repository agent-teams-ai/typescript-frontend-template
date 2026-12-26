import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { Page } from "playwright";
import { inputIdentity } from "../support/theme-inputs.ts";

export const expectedStyleOwner = `${inputIdentity.id}-${inputIdentity.channel}`;
const ownedStyles = (page: Page) =>
  page.locator(`style[data-ui-theme-owner="${expectedStyleOwner}"]`);

/** Shared browser and desktop assertion; this requires no test module transport. */
export async function assertStyleOwner(page: Page): Promise<void> {
  const owned = ownedStyles(page);
  // Static HTML contains the marker before the installer claims the rendered stylesheet.
  await owned.first().waitFor({ state: "attached", timeout: 10_000 });
  assert.equal(
    await page.locator('meta[name="ui-theme-owner"]').getAttribute("content"),
    expectedStyleOwner,
  );
}

/** Run the actual installed styles entry through the HTTP test host. */
export async function checkStyleOwnership(page: Page): Promise<void> {
  await assertStyleOwner(page);
  const owned = ownedStyles(page);
  const before = await owned.evaluateAll((elements) =>
    elements.map((element) =>
      [...(element as HTMLStyleElement).sheet!.cssRules].map((rule) => rule.cssText).join("\n"),
    ),
  );
  const require = createRequire(new URL("../../apps/universal/package.json", import.meta.url));
  const entry = await readFile(require.resolve("@agent-teams/ui-tamagui/styles"), "utf8");
  const moduleUrl = new URL("/__ui-style-ownership-test__.js", page.url()).href;
  await page.route(moduleUrl, (route) =>
    route.fulfill({ contentType: "text/javascript", body: entry }),
  );
  try {
    const result = await page.evaluate(async (url) => {
      const module = (await import(url)) as {
        readonly installThemeStyles: (owner: string, readCss: () => string) => boolean;
      };
      let reads = 0;
      try {
        module.installThemeStyles("incompatible-independent-host", () => {
          reads++;
          return ":root { --foreign-host: 1; }";
        });
        return { reads, error: "" };
      } catch (error) {
        return { reads, error: (error as Error).message };
      }
    }, moduleUrl);
    assert.match(result.error, /UI_THEME_STYLES_OWNER_CONFLICT/u);
    assert.equal(result.reads, 0, "an independent Host is refused before reading or replacing CSS");
    assert.deepEqual(
      await owned.evaluateAll((elements) =>
        elements.map((element) =>
          [...(element as HTMLStyleElement).sheet!.cssRules].map((rule) => rule.cssText).join("\n"),
        ),
      ),
      before,
    );
    assert.equal(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue("--foreign-host"),
      ),
      "",
    );
  } finally {
    await page.unroute(moduleUrl);
  }
}
