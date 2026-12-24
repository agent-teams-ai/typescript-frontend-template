import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import { chromium, type Browser, type Page } from "playwright";

export interface SmokeContext {
  readonly browser: Browser;
  readonly page: Page;
  readonly origin: string;
}

/** Owns the loopback host and Chromium, and fails on any page, console or HTTP error. */
export async function runBrowserSmoke(
  name: string,
  host: RequestListener,
  scenario: (context: SmokeContext) => Promise<void>,
): Promise<void> {
  const server = createServer(host);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const errors: string[] = [];
  try {
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("Server address unavailable");
    }
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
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
      await scenario({ browser, page, origin: `http://127.0.0.1:${address.port}` });
      assert.deepEqual(errors, [], "browser errors");
      console.log(`PASS: ${name}`);
    } finally {
      await browser.close();
    }
  } catch (error) {
    console.error("FAIL:", error);
    if (errors.length > 0) {
      console.error("Browser errors:", errors.join("\n"));
    }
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
