import assert from "node:assert/strict";
import test from "node:test";
import { inputCookieName } from "../../../tests/support/theme-inputs.ts";
import { brandKeys, defaultChoice } from "../src/theme/ThemeProvider/themeChoices.ts";
import {
  formatThemeCookie,
  readThemeCookie,
  themeCookieName,
} from "../src/theme/ThemeProvider/themeCookie.ts";

void test("all brands round trip through the product cookie; forged and foreign cookies fall back", () => {
  assert.equal(
    themeCookieName,
    inputCookieName,
    "namespace follows the raw copied product identity",
  );
  for (const brand of brandKeys) {
    const choice = { brand, appearance: "System" } as const;
    const stored = formatThemeCookie(choice, true);
    assert.match(stored, /; SameSite=Lax; Secure$/u);
    assert.equal(formatThemeCookie(choice, false).includes("; Secure"), false);
    const pair = stored.slice(0, stored.indexOf(";"));
    assert.deepEqual(readThemeCookie(`first=1; ${pair}; last=2`), choice);
    const forged = [
      "",
      "removedBrand.Dark",
      "constructor.Dark",
      `${brand}.dark`,
      `${brand}.Dark.x`,
    ];
    for (const header of [
      null,
      `other-${pair}`,
      `theme-choice=${brand}.Dark`,
      ...forged.map((value) => `${inputCookieName}=${value}`),
    ]) {
      assert.deepEqual(readThemeCookie(header), defaultChoice, String(header));
    }
    assert.deepEqual(
      readThemeCookie(`different-product-development-theme-choice=${brand}.Dark; ${pair}`),
      choice,
    );
  }
});
