import { brands, defaultBrand } from "../tokens.ts";

export { brands, defaultBrand };
export type Brand = keyof typeof brands;
export type Appearance = "Light" | "Dark" | "System";
export const appearances: readonly Appearance[] = ["Light", "Dark", "System"];
export const brandKeys = Object.keys(brands) as Brand[];

export interface ThemeChoice {
  readonly brand: Brand;
  readonly appearance: Appearance;
}
export const defaultChoice: ThemeChoice = { brand: defaultBrand, appearance: "Light" };

type SystemScheme = "light" | "dark" | null | undefined;

const isBrand = (value: string): value is Brand => Object.hasOwn(brands, value);

export function formatChoice({ brand, appearance }: ThemeChoice): string {
  return `${brand}.${appearance}`;
}

/** The value comes from outside the application, so anything unknown becomes the default. */
export function parseChoice(value: string | null | undefined): ThemeChoice {
  const [brand = "", name = "", ...rest] = value?.split(".") ?? [];
  const appearance = appearances.find((known) => known === name);
  return isBrand(brand) && appearance !== undefined && rest.length === 0
    ? { brand, appearance }
    : defaultChoice;
}

export function resolveMode(appearance: Appearance, system: SystemScheme): "Light" | "Dark" {
  return appearance === "System" ? (system === "dark" ? "Dark" : "Light") : appearance;
}

export function resolveTheme(brand: string, appearance: Appearance, system: SystemScheme) {
  return brands[isBrand(brand) ? brand : defaultBrand][resolveMode(appearance, system)];
}
