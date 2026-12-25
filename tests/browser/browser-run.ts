import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from "playwright";

const engines = { chromium, firefox, webkit };
type Engine = keyof typeof engines;

export interface SmokeContext {
  readonly browser: Browser;
  readonly engine: Engine;
  readonly page: Page;
  readonly origin: string;
  /** Opens another visitor's page under the same error checks. */
  readonly openPage: (options?: BrowserContextOptions) => Promise<Page>;
}
type Scenario = (context: SmokeContext) => Promise<void>;

/** Engines come from the command line, for example `pnpm test:web firefox webkit`. */
function selectedEngines(): readonly Engine[] {
  const names = process.argv.slice(2);
  return (names.length === 0 ? ["chromium"] : names).map((name) => {
    if (!Object.hasOwn(engines, name)) {
      throw new Error(`Unknown browser engine: ${name}`);
    }
    return name as Engine;
  });
}

async function runEngine(engine: Engine, origin: string, scenario: Scenario): Promise<void> {
  const errors: string[] = [];
  const browser = await engines[engine].launch({ headless: true });
  try {
    const openPage = async (options: BrowserContextOptions = {}) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...options });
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
      return page;
    };
    await scenario({ browser, engine, page: await openPage(), origin, openPage });
    assert.deepEqual(errors, [], "browser errors");
  } catch (error) {
    if (errors.length > 0) {
      console.error("Browser errors:", errors.join("\n"));
    }
    throw error;
  } finally {
    await browser.close();
  }
}

/** Owns the loopback host and the browsers, and fails on any page, console or HTTP error. */
export async function runBrowserSmoke(
  name: string,
  host: RequestListener,
  scenario: Scenario,
): Promise<void> {
  const selected = selectedEngines();
  const server = createServer(host);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("Server address unavailable");
    }
    for (const engine of selected) {
      // Engines run one after another, so a failure names a single browser.
      await runEngine(engine, `http://127.0.0.1:${address.port}`, scenario);
      console.log(`PASS (${engine}): ${name}`);
    }
  } catch (error) {
    console.error("FAIL:", error);
    process.exitCode = 1;
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }
}
