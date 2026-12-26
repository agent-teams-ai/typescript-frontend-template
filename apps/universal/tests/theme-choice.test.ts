import assert from "node:assert/strict";
import test from "node:test";
import {
  assertBrandMappings,
  inputBrands,
  inputColor,
  inputDefault,
  modes,
} from "../../../tests/support/theme-inputs.ts";
import {
  brands,
  defaultBrand,
  formatChoice,
  parseChoice,
  resolveTheme,
} from "../src/theme/ThemeProvider/themeChoices.ts";
import { themes } from "../src/theme/tokens.ts";

void test("generated brands, defaults, colors and all modes match independent raw inputs", () => {
  assertBrandMappings(brands);
  assert.equal(defaultBrand, inputDefault.id);
  for (const brand of inputBrands) {
    for (const mode of modes) {
      assert.equal(resolveTheme(brand.id, mode, null), brand[mode]);
      const palette = themes[resolveTheme(brand.id, mode, null)];
      for (const [role, hex] of Object.entries(palette)) {
        const channels = hex
          .slice(1)
          .match(/.{2}/gu)
          ?.map((byte) => Number.parseInt(byte, 16));
        assert.equal(`rgb(${channels?.join(", ")})`, inputColor(brand, mode, role));
      }
      assert.deepEqual(parseChoice(`${brand.id}.${mode}`), {
        brand: brand.id,
        appearance: mode,
      });
    }
    assert.equal(resolveTheme(brand.id, "System", "dark"), brand.Dark);
    assert.equal(resolveTheme(brand.id, "System", null), brand.Light);
  }
  assert.equal(resolveTheme("removedBrand", "System", null), inputDefault.Light);
  assert.equal(formatChoice(parseChoice("removedBrand.Dark")), `${inputDefault.id}.Light`);
});
