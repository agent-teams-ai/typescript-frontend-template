import assert from "node:assert/strict";
import test from "node:test";
import {
  brandKeys,
  brands,
  defaultBrand,
  resolveTheme,
} from "../src/theme/ThemeProvider/themeChoices.ts";

void test("all declared brands resolve both modes and unknown input falls back", () => {
  for (const brand of brandKeys) {
    assert.equal(resolveTheme(brand, "Light", "dark"), brands[brand].Light);
    assert.equal(resolveTheme(brand, "Dark", "light"), brands[brand].Dark);
    assert.equal(resolveTheme(brand, "System", "dark"), brands[brand].Dark);
    assert.equal(resolveTheme(brand, "System", null), brands[brand].Light);
  }
  assert.equal(resolveTheme("unknown", "System", null), brands[defaultBrand].Light);
});
