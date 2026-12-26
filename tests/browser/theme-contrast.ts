import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import { inputBrands, inputColor, modes, type InputBrand } from "../support/theme-inputs.ts";

export const brandButton = (page: Page, brand: InputBrand) =>
  page.getByTestId("brand-options").getByRole("button", { name: brand.label, exact: true });
export const appearanceButton = (page: Page, appearance: string) =>
  page.getByTestId("appearance-options").getByRole("button", { name: appearance, exact: true });

function rgba(value: string): number[] {
  const channels = value.match(/[\d.]+/gu)?.map(Number) ?? [];
  return [channels[0] ?? 0, channels[1] ?? 0, channels[2] ?? 0, channels[3] ?? 1];
}

function blend(front: readonly number[], back: readonly number[]): number[] {
  const frontAlpha = front[3] ?? 1;
  const backAlpha = back[3] ?? 1;
  const alpha = frontAlpha + backAlpha * (1 - frontAlpha);
  return [0, 1, 2]
    .map((index) =>
      alpha === 0
        ? 0
        : ((front[index] ?? 0) * frontAlpha + (back[index] ?? 0) * backAlpha * (1 - frontAlpha)) /
          alpha,
    )
    .concat(alpha);
}

/** Read the DOM once; compose text and fills together under each ancestor's opacity. */
async function renderedColors(locator: Locator) {
  const { color, layers } = await locator.evaluate((element) => {
    const ancestors = [];
    for (let node: Element | null = element; node !== null; node = node.parentElement) {
      const style = getComputedStyle(node);
      ancestors.push({
        background: style.backgroundColor,
        opacity: Number(style.opacity),
        disabled: node.matches(":disabled,[aria-disabled=true]"),
      });
    }
    return { color: getComputedStyle(element).color, layers: ancestors };
  });
  let background = [0, 0, 0, 0];
  let foreground = rgba(color);
  for (const layer of layers) {
    const fill = rgba(layer.background);
    background = blend(background, fill);
    foreground = blend(foreground, fill);
    background[3] = (background[3] ?? 1) * layer.opacity;
    foreground[3] = (foreground[3] ?? 1) * layer.opacity;
  }
  return {
    foreground: blend(foreground, [255, 255, 255, 1]).slice(0, 3),
    background: blend(background, [255, 255, 255, 1]).slice(0, 3),
    disabled: layers.some((layer) => layer.disabled),
  };
}

function luminance(color: readonly number[]): number {
  return color.reduce((sum, byte, index) => {
    const channel = byte / 255;
    return (
      sum +
      (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4) *
        ([0.2126, 0.7152, 0.0722][index] ?? 0)
    );
  }, 0);
}

function ratio(foreground: readonly number[], background: readonly number[]): number {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

async function checkText(locator: Locator, name: string): Promise<void> {
  const actual = await renderedColors(locator);
  const contrast = ratio(actual.foreground, actual.background);
  // Inactive controls are exempt from WCAG text contrast. Still inspect the computed pair
  // and reject completely invisible labels; every enabled control must meet ordinary text AA.
  assert.ok(
    contrast >= (actual.disabled ? 1.1 : 4.5),
    `${name}: rendered contrast ${contrast.toFixed(2)}`,
  );
}

export async function checkThemeContrast(page: Page): Promise<void> {
  for (const name of [
    "workspace-label",
    "preview-live",
    "appearance-link",
    "document-preview",
    "document-title",
  ]) {
    await checkText(page.getByTestId(name), name);
  }
  const buttons = page.getByRole("button");
  for (const button of await buttons.all()) {
    // Button text has its own semantic color; the wrapper can have the browser default.
    const label = button.locator("span").last();
    await checkText((await label.count()) > 0 ? label : button, await button.innerText());
  }
}

/** Keyboard focus must remain visible against the enclosing panel, not only the field fill. */
async function checkFieldFocus(
  page: Page,
  brand: InputBrand,
  mode: "Light" | "Dark",
): Promise<void> {
  const field = page.getByTestId("document-title");
  await page.keyboard.press("Escape");
  await field.focus();
  const focus = await field.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      color: style.outlineColor,
      width: Number.parseFloat(style.outlineWidth),
      style: style.outlineStyle,
    };
  });
  assert.equal(focus.color, inputColor(brand, mode, "focus"), "focus uses the verified role");
  assert.equal(focus.style, "solid");
  assert.ok(focus.width >= 2, "keyboard focus has a visible outline");
  const backing = await renderedColors(field.locator(".."));
  const color = focus.color.match(/[\d.]+/gu)?.map(Number) ?? [];
  assert.ok(
    ratio(color, backing.background) >= 3,
    "focus outline contrasts with the actual enclosing panel",
  );
}

/** Each raw manifest palette must be observable, so swapped generated mappings cannot pass. */
export async function checkAllThemeInputs(page: Page): Promise<void> {
  for (const brand of inputBrands) {
    for (const mode of modes) {
      await brandButton(page, brand).click();
      await appearanceButton(page, mode).click();
      assert.equal(
        await page
          .getByTestId("document-preview")
          .evaluate((element) => getComputedStyle(element).color),
        inputColor(brand, mode),
      );
      for (const name of ["workspace-label", "preview-live", "appearance-link"]) {
        assert.equal(
          await page.getByTestId(name).evaluate((element) => getComputedStyle(element).color),
          inputColor(brand, mode),
          `${name} uses a verified foreground`,
        );
      }
      await checkThemeContrast(page);
      await checkFieldFocus(page, brand, mode);
    }
  }
}

/** Demonstrates the rendered contrast assertion rejects the original invisible-link regression. */
export async function checkContrastNegativeControl(page: Page): Promise<void> {
  const label = page.getByTestId("workspace-label");
  const before = await label.getAttribute("style");
  const actual = await renderedColors(label);
  try {
    await label.evaluate((element, background) => {
      (element as HTMLElement).style.color = `rgb(${background.join(", ")})`;
    }, actual.background);
    await assert.rejects(
      () => checkText(label, "negative control"),
      /negative control: rendered contrast 1\.00/u,
    );
  } finally {
    await label.evaluate((element, style) => {
      if (style === null) {
        element.removeAttribute("style");
      } else {
        element.setAttribute("style", style);
      }
    }, before);
  }
  await checkText(label, "restored foreground");
}
