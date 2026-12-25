import assert from "node:assert/strict";
import test from "node:test";
import { defaultChoice } from "../src/theme/ThemeProvider/themeChoices.ts";
import { formatThemeCookie, readThemeCookie } from "../src/theme/ThemeProvider/themeCookie.ts";

void test("a stored choice returns, and anything a visitor can forge becomes the default", () => {
  const choice = { brand: "forest", appearance: "System" } as const;
  const stored = formatThemeCookie(choice, true);
  assert.match(stored, /; SameSite=Lax; Secure$/u);
  const pair = stored.slice(0, stored.indexOf(";"));
  assert.deepEqual(readThemeCookie(`first=1; ${pair}; last=2`), choice);
  const forged = ["", "unknown.Dark", "constructor.Dark", "forest.dark", "forest.Dark.x"];
  for (const header of [null, `other-${pair}`, ...forged.map((value) => `theme-choice=${value}`)]) {
    assert.deepEqual(readThemeCookie(header), defaultChoice, String(header));
  }
});
