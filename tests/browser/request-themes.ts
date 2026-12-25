import assert from "node:assert/strict";
import { request } from "node:http";
import type { Page } from "playwright";
import type { SmokeContext } from "./browser-run.ts";

const cookieName = "theme-choice";
const choices = ["ocean.Light", "ocean.Dark", "forest.Light", "forest.Dark"] as const;
const paths = ["/", "/appearance"] as const;

interface RenderedPage {
  readonly status: number | undefined;
  readonly cacheControl: string | undefined;
  readonly html: string;
}

/** Sends the exact cookie header, including values that a browser would refuse to store. */
function render(url: string, cookie?: string): Promise<RenderedPage> {
  return new Promise((resolve, reject) => {
    const headers = { accept: "text/html", ...(cookie === undefined ? {} : { cookie }) };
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

/** The theme class on the rendered content, the recorded choice and the pressed buttons. */
function describeHtml(html: string) {
  return {
    recorded: [...html.matchAll(/<meta name="theme-choice" content="([^"]*)"/gu)].map(([, c]) => c),
    themes: [
      ...new Set(
        [...html.matchAll(/class="([^"]*)"/gu)]
          .flatMap(([, names = ""]) => names.split(/\s+/u))
          .filter((name) => /^t_(?:ocean|forest)/u.test(name)),
      ),
    ],
    pressed: [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>(.*?)<\/button>/gu)].map(
      ([, content = ""]) => content.match(/(?<=^|>)[^<>]+/gu)?.join(""),
    ),
  };
}

function expectedHtml(choice: string) {
  const [brand = "", appearance = ""] = choice.split(".");
  return {
    recorded: [choice],
    themes: [`t_${brand}${appearance}`],
    pressed: [`${brand.slice(0, 1).toUpperCase()}${brand.slice(1)}`, appearance],
  };
}

async function checkConcurrentHtml(origin: string): Promise<void> {
  const visits = Array.from({ length: 10 }, () =>
    choices.flatMap((choice) => paths.map((path) => ({ choice, path }))),
  ).flat();
  const pages = await Promise.all(
    visits.map(({ choice, path }) =>
      render(origin + path, `other=1; ${cookieName}=${choice}; last=2`),
    ),
  );
  for (const [index, page] of pages.entries()) {
    const visit = visits[index];
    assert.ok(visit);
    assert.equal(page.status, 200);
    assert.equal(page.cacheControl, "private, no-store", "personal HTML must not be shared");
    assert.deepEqual(describeHtml(page.html), expectedHtml(visit.choice), visit.path);
  }
  const fallbacks = [undefined, "", `${cookieName}=`, `${cookieName}=constructor.Dark`].concat(
    `${cookieName}="><script>alert(1)</script>`,
    `not-${cookieName}=forest.Dark`,
  );
  for (const page of await Promise.all(fallbacks.map((cookie) => render(origin, cookie)))) {
    assert.deepEqual(describeHtml(page.html), expectedHtml("ocean.Light"));
  }
}

const forestDark = "rgb(237, 247, 239)";

const previewColor = (page: Page) =>
  page.getByTestId("document-preview").evaluate((element) => getComputedStyle(element).color);

/** Two visitors load at the same time. Each sees one theme before JavaScript and after hydration. */
async function checkVisitors({ origin, openPage }: SmokeContext): Promise<void> {
  const expected = { "forest.Dark": forestDark, "ocean.Light": "rgb(20, 37, 56)" };
  await Promise.all(
    Object.entries(expected).map(async ([choice, color]) => {
      const cookie = { name: cookieName, value: choice, url: origin };
      const plain = await openPage({ javaScriptEnabled: false });
      await plain.context().addCookies([cookie]);
      await plain.goto(origin);
      assert.equal(await previewColor(plain), color, `${choice} before JavaScript`);
      await plain.close();

      const page = await openPage();
      await page.context().addCookies([cookie]);
      await page.goto(origin, { waitUntil: "networkidle" });
      assert.equal(await previewColor(page), color, `${choice} after hydration`);
      const title = page.getByTestId("document-title");
      await title.fill(`Draft of ${choice}`);
      await title.press("Enter");
      await page.getByTestId("document-revision").filter({ hasText: "Revision 1" }).waitFor();
      assert.equal(await title.inputValue(), `Draft of ${choice}`);
      await page.close();
    }),
  );
}

async function checkRemembered({ origin, openPage }: SmokeContext): Promise<void> {
  const page = await openPage({ colorScheme: "dark" });
  await page.goto(origin, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Forest" }).click();
  await page.getByRole("button", { name: "System", exact: true }).click();
  assert.equal(await previewColor(page), forestDark, "System follows the dark color scheme");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(
    await previewColor(page),
    forestDark,
    "a reload keeps the choice and the system mode",
  );
  const system = page.getByRole("button", { name: "System", exact: true });
  assert.equal(await system.getAttribute("aria-pressed"), "true");
  await page.close();
}

/** The server renders the theme of the request itself, never the previous visitor's or a default. */
export async function checkRequestThemes(context: SmokeContext): Promise<void> {
  await checkConcurrentHtml(context.origin);
  await checkVisitors(context);
  await checkRemembered(context);
}
