import { brands, defaultBrand } from "../tokens.ts";

export { brands, defaultBrand };
export type Brand = keyof typeof brands;
export type Appearance = "Light" | "Dark" | "System";
export const appearances: readonly Appearance[] = ["Light", "Dark", "System"];
export const brandKeys = Object.keys(brands) as Brand[];

export function resolveTheme(
  brand: string,
  appearance: Appearance,
  system: "light" | "dark" | null | undefined,
) {
  const selected: Brand = Object.hasOwn(brands, brand) ? (brand as Brand) : defaultBrand;
  const resolved = appearance === "System" ? (system === "dark" ? "Dark" : "Light") : appearance;
  return brands[selected][resolved];
}
