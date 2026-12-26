import assert from "node:assert/strict";
import type { SmokeContext } from "./browser-run.ts";
import { inputColor, inputDefault, inputIdentity } from "../support/theme-inputs.ts";
import { appearanceButton, checkAllThemeInputs } from "./theme-contrast.ts";
import { checkStyleOwnership, expectedStyleOwner } from "./style-ownership.ts";

/** Published routes with text that only their own pre-rendered HTML contains. */
const routes = [
  { path: "/", title: inputIdentity.name, text: "Give your ideas a name." },
  {
    path: "/appearance",
    title: `Appearance — ${inputIdentity.name}`,
    text: "Back to document",
  },
] as const;

/** Shared contract for hosts that render HTML before the application starts. */
export async function checkRenderedPages({ page, origin, openPage }: SmokeContext): Promise<void> {
  const responses = await Promise.all(
    routes.map(({ path }) => page.request.get(origin + path, { headers: { accept: "text/html" } })),
  );
  for (const [index, route] of routes.entries()) {
    const response = responses[index];
    assert.ok(response);
    assert.equal(response.status(), 200, route.path);
    const html = await response.text();
    assert.ok(
      html.includes(`<meta name="ui-theme-owner" content="${expectedStyleOwner}"`),
      `${route.path} style ownership is emitted before hydration`,
    );
    assert.ok(html.includes(`>${route.title}</title>`), `${route.path} title before JavaScript`);
    assert.ok(html.includes(route.text), `${route.path} content before JavaScript`);
    assert.ok(
      html.includes('data-href="tamagui-css '),
      `${route.path} theme styles before JavaScript`,
    );
    for (const other of routes) {
      assert.equal(html.includes(other.text), other === route, `${route.path} own content only`);
    }
  }
  for (const missing of ["/no-such-page", "/missing-asset.js"]) {
    const response = await page.request.get(origin + missing, {
      headers: { accept: "text/html" },
    });
    assert.equal(response.status(), 404, missing);
  }

  const plain = await openPage({ javaScriptEnabled: false });
  await plain.goto(origin);
  assert.equal(
    await plain
      .getByTestId("document-preview")
      .evaluate((element) => getComputedStyle(element).color),
    inputColor(inputDefault, "Light"),
    "default theme colors before JavaScript",
  );
  await plain.close();

  await page.goto(origin, { waitUntil: "networkidle" });
  await checkStyleOwnership(page);
  const title = page.getByTestId("document-title");
  await title.fill("Hydrated document");
  await title.press("Enter");
  await page.getByTestId("document-revision").filter({ hasText: "Revision 1" }).waitFor();
  await checkAllThemeInputs(page);
  await page.getByRole("link", { name: "Appearance settings" }).click();
  await page.getByRole("button", { name: "Back to document" }).waitFor();
  await page.goBack();
  assert.equal(await title.inputValue(), "Hydrated document");

  await page.goto(`${origin}/appearance`, { waitUntil: "networkidle" });
  await page.reload({ waitUntil: "networkidle" });
  const dark = appearanceButton(page, "Dark");
  await dark.click();
  assert.equal(await dark.getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "Back to document" }).click();
  assert.equal(await title.inputValue(), "", "a reload starts a new session");
}
