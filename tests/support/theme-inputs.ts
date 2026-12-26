import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export interface InputBrand {
  readonly id: string;
  readonly label: string;
  readonly Light: string;
  readonly Dark: string;
}
export type Mode = "Light" | "Dark";
export const modes: readonly Mode[] = ["Light", "Dark"];
type Palette = Readonly<Record<string, string>>;
const root = new URL("../../", import.meta.url);
export const inputIdentity = JSON.parse(
  await readFile(new URL("product-identity.json", root), "utf8"),
) as { readonly id: string; readonly channel: string; readonly name: string };
export const inputCookieName = `${inputIdentity.id}-${inputIdentity.channel}-theme-choice`;

/** Expectations come from author inputs, independently of the generated TS and theme converter. */
export const inputBrands = JSON.parse(
  await readFile(new URL("tokens/brands.json", root), "utf8"),
) as readonly InputBrand[];
const firstBrand = inputBrands[0];
assert.ok(firstBrand, "at least one input brand");
export const inputDefault: InputBrand = firstBrand;
export const inputPalettes: Readonly<Record<string, Palette>> = Object.fromEntries<Palette>(
  await Promise.all(
    [...new Set(inputBrands.flatMap(({ Light, Dark }) => [Light, Dark]))].map(
      async (name): Promise<readonly [string, Palette]> => {
        const raw = JSON.parse(
          await readFile(new URL(`tokens/${name}.json`, root), "utf8"),
        ) as Record<
          string,
          {
            readonly $value: {
              readonly colorSpace: string;
              readonly components: readonly number[];
            };
          }
        >;
        return [
          name,
          Object.fromEntries(
            Object.entries(raw).map(([role, { $value: value }]): readonly [string, string] => {
              assert.equal(value.colorSpace, "srgb", `${name}.${role} oracle supports sRGB inputs`);
              assert.equal(value.components.length, 3);
              const bytes = value.components.map((channel) => Math.round(channel * 255));
              return [role, `rgb(${bytes.join(", ")})`];
            }),
          ),
        ];
      },
    ),
  ),
);

export function inputColor(brand: InputBrand, mode: Mode, role = "text"): string {
  const color = inputPalettes[brand[mode]]?.[role];
  assert.ok(
    color !== undefined && color.length > 0,
    `${brand.id}.${mode}.${role} exists in the source palette`,
  );
  return color;
}

/** Compare the actual consumer mapping with author inputs, including default order. */
export function assertBrandMappings(
  actual: Readonly<
    Record<string, { readonly label: string; readonly Light: string; readonly Dark: string }>
  >,
): void {
  assert.deepEqual(
    Object.keys(actual),
    inputBrands.map(({ id }) => id),
    "brand order and default",
  );
  for (const { id, label, Light, Dark } of inputBrands) {
    assert.deepEqual(
      actual[id],
      { label, Light, Dark },
      `${id}: generated mapping matches raw manifest`,
    );
  }
}
