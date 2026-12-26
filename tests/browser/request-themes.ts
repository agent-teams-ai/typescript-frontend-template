import assert from "node:assert/strict";
import { request } from "node:http";
import type { Page } from "playwright";
import type { SmokeContext } from "./browser-run.ts";
import { appearanceButton, brandButton, checkThemeContrast } from "./theme-contrast.ts";
import {
  inputBrands,
  inputColor,
  inputCookieName,
  inputDefault,
  type InputBrand,
} from "../support/theme-inputs.ts";

const appearances = ["Light", "Dark", "System"] as const;
const choices = inputBrands.flatMap((brand) =>
  appearances.map((appearance) => ({ brand, appearance })),
);
const paths = ["/", "/appearance"] as const;
type VisitChoice = (typeof choices)[number];
const encodedChoice = ({ brand, appearance }: VisitChoice) => `${brand.id}.${appearance}`;
const fallback: VisitChoice = { brand: inputDefault, appearance: "Light" };

interface RenderedPage {
  readonly status: number | undefined;
  readonly cacheControl: string | undefined;
  readonly html: string;
}

/** Sends the exact cookie header, including values that a browser would refuse to store. */
function render(url: string, cookie?: string): Promise<RenderedPage> {
  return new Promise((resolve, reject) => {
    const headers = {
      accept: "text/html",
      ...(cookie === undefined ? {} : { cookie }),
    };
    request(url, { headers, agent: false }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.once("error", reject);
      response.once("end", () => {
        resolve({
          status: response.statusCode,
          cacheControl: response.headers["cache-control"],
          html: Buffer.concat(chunks).toString("utf8"),
        });
      });
    })
      .once("error", reject)
      .end();
  });
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;");

/** Palette names and display labels are independent fields in the raw manifest. */
function checkHtml(html: string, choice: VisitChoice): void {
  const knownThemes = new Set(
    inputBrands.flatMap(({ Light, Dark }) => [`t_${Light}`, `t_${Dark}`]),
  );
  const classes = [
    ...new Set(
      [...html.matchAll(/class="([^"]*)"/gu)]
        .flatMap(([, names = ""]) => names.split(/\s+/u))
        .filter((name) => knownThemes.has(name)),
    ),
  ];
  assert.deepEqual(classes, [`t_${choice.brand[choice.appearance === "Dark" ? "Dark" : "Light"]}`]);
  assert.ok(html.includes(`<meta name="${inputCookieName}" content="${encodedChoice(choice)}"`));
  const pressed = [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>(.*?)<\/button>/gu)].map(
    ([, content = ""]) => content.match(/(?<=^|>)[^<>]+/gu)?.join(""),
  );
  assert.deepEqual(pressed, [escapeHtml(choice.brand.label), choice.appearance]);
}

async function checkConcurrentHtml(origin: string): Promise<void> {
  const visits = Array.from({ length: 4 }, () =>
    choices.flatMap((choice) => paths.map((path) => ({ choice, path }))),
  ).flat();
  const pages = await Promise.all(
    visits.map(({ choice, path }) =>
      render(origin + path, `other=1; ${inputCookieName}=${encodedChoice(choice)}; last=2`),
    ),
  );
  for (const [index, page] of pages.entries()) {
    const visit = visits[index];
    assert.ok(visit);
    assert.equal(page.status, 200);
    assert.equal(page.cacheControl, "private, no-store", "personal HTML must not be shared");
    checkHtml(page.html, visit.choice);
  }
  const fallbacks = [
    undefined,
    "",
    `${inputCookieName}=`,
    `${inputCookieName}=constructor.Dark`,
    `${inputCookieName}=removedBrand.Dark`,
    `${inputCookieName}="><script>alert(1)</script>`,
    `not-${inputCookieName}=${inputDefault.id}.Dark`,
    `theme-choice=${inputDefault.id}.Dark`,
    `other-product-development-theme-choice=${inputDefault.id}.Dark`,
  ];
  for (const page of await Promise.all(fallbacks.map((cookie) => render(origin, cookie)))) {
    checkHtml(page.html, fallback);
  }
}

const previewColor = (page: Page) =>
  page.getByTestId("document-preview").evaluate((element) => getComputedStyle(element).color);

// System deliberately starts with the server's light fallback. Network idle does not imply
// that React has committed the client scheme. Keep the exact color check after that transition.
async function waitForDarkSystemTheme(page: Page, brand: InputBrand): Promise<void> {
  await page.waitForFunction(
    (theme) => document.getElementsByClassName(theme).length > 0,
    `t_${brand.Dark}`,
    { timeout: 10_000 },
  );
}

/** Every palette is checked before JavaScript, then after hydration with a dark system scheme. */
async function checkVisitors({ origin, openPage }: SmokeContext): Promise<void> {
  await Promise.all(
    choices.map(async (choice) => {
      const value = encodedChoice(choice);
      const cookie = { name: inputCookieName, value, url: origin };
      const plain = await openPage({
        javaScriptEnabled: false,
        colorScheme: "dark",
      });
      await plain.context().addCookies([cookie]);
      await plain.goto(origin);
      assert.equal(
        await previewColor(plain),
        inputColor(choice.brand, choice.appearance === "Dark" ? "Dark" : "Light"),
        `${value} before JavaScript`,
      );
      await checkThemeContrast(plain);
      await plain.close();

      const page = await openPage({ colorScheme: "dark" });
      await page.context().addCookies([cookie]);
      await page.goto(origin, { waitUntil: "networkidle" });
      if (choice.appearance === "System") {
        await waitForDarkSystemTheme(page, choice.brand);
      }
      assert.equal(
        await previewColor(page),
        inputColor(choice.brand, choice.appearance === "Light" ? "Light" : "Dark"),
        `${value} after hydration`,
      );
      assert.equal(await brandButton(page, choice.brand).getAttribute("aria-pressed"), "true");
      assert.equal(
        await appearanceButton(page, choice.appearance).getAttribute("aria-pressed"),
        "true",
      );
      const title = page.getByTestId("document-title");
      await title.fill(`Draft of ${value}`);
      await title.press("Enter");
      await page.getByTestId("document-revision").filter({ hasText: "Revision 1" }).waitFor();
      assert.equal(await title.inputValue(), `Draft of ${value}`);
      await checkThemeContrast(page);
      await page.close();
    }),
  );
}

async function checkRemembered({ origin, openPage }: SmokeContext): Promise<void> {
  const brand: InputBrand = inputBrands.at(-1) ?? inputDefault;
  const page = await openPage({ colorScheme: "dark" });
  const foreignName = `other-${inputCookieName}`;
  const foreignValue = `${inputDefault.id}.Dark`;
  await page.context().addCookies([{ name: foreignName, value: foreignValue, url: origin }]);
  await page.goto(origin, { waitUntil: "networkidle" });
  assert.equal(
    await previewColor(page),
    inputColor(inputDefault, "Light"),
    "a second product on this hostname cannot select our theme",
  );
  await brandButton(page, brand).click();
  await appearanceButton(page, "System").click();
  await waitForDarkSystemTheme(page, brand);
  assert.equal(
    await previewColor(page),
    inputColor(brand, "Dark"),
    "System follows the dark color scheme",
  );
  await page.reload({ waitUntil: "networkidle" });
  await waitForDarkSystemTheme(page, brand);
  assert.equal(
    await previewColor(page),
    inputColor(brand, "Dark"),
    "reload keeps the choice and system mode",
  );
  assert.equal(await appearanceButton(page, "System").getAttribute("aria-pressed"), "true");
  const stored = await page.context().cookies();
  assert.equal(stored.find(({ name }) => name === inputCookieName)?.value, `${brand.id}.System`);
  assert.equal(
    stored.find(({ name }) => name === foreignName)?.value,
    foreignValue,
    "remembering our choice preserves the other product cookie",
  );
  assert.equal(
    stored.some(({ name }) => name === "theme-choice"),
    false,
    "no shared legacy cookie is written",
  );
  await page.close();
}

export async function checkRequestThemes(context: SmokeContext): Promise<void> {
  await checkConcurrentHtml(context.origin);
  await checkVisitors(context);
  await checkRemembered(context);
}
