import { readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import StyleDictionary from "style-dictionary";

const root = new URL("../../", import.meta.url);
const manifest = "brands.json";
const keys = [
  "surface",
  "panel",
  "text",
  "muted",
  "accent",
  "onAccent",
  "border",
  "focus",
  "danger",
] as const;
interface Brand {
  readonly id: string;
  readonly label: string;
  readonly Light: string;
  readonly Dark: string;
}
const themes: Record<string, Record<string, string>> = {};

async function readJson(name: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(`tokens/${name}`, root), "utf8"));
}

/** The manifest is the only list of brands. The first entry is the product default. */
function parseBrands(value: unknown): readonly Brand[] {
  const fields = ["id", "label", "Light", "Dark"];
  const identifier = /^[a-z][a-zA-Z0-9]*$/u;
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${manifest} must list at least one brand`);
  }
  const brands = value.map((entry: unknown): Brand => {
    if (
      typeof entry !== "object" ||
      entry === null ||
      Object.keys(entry).toSorted().join() !== fields.toSorted().join() ||
      Object.values(entry).some((field) => typeof field !== "string" || field.trim() === "")
    ) {
      throw new Error(`Each brand in ${manifest} requires exactly: ${fields.join(", ")}`);
    }
    const brand = entry as Brand;
    if (![brand.id, brand.Light, brand.Dark].every((name) => identifier.test(name))) {
      throw new Error(`Unsupported brand or theme identifier: ${brand.id}`);
    }
    return brand;
  });
  if (new Set(brands.map(({ id }) => id)).size !== brands.length) {
    throw new Error(`Brand identifiers must be unique in ${manifest}`);
  }
  return brands;
}

function color(value: unknown, name: string): string {
  if (typeof value !== "object" || value === null) {
    throw new Error(`Unsupported color: ${name}`);
  }
  const v = value as { colorSpace?: unknown; components?: unknown; alpha?: unknown };
  if (
    v.colorSpace !== "srgb" ||
    (v.alpha !== undefined && v.alpha !== 1) ||
    !Array.isArray(v.components) ||
    v.components.length !== 3 ||
    !v.components.every(
      (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1,
    )
  ) {
    throw new Error(`Unsupported color: ${name}`);
  }
  return (
    "#" +
    v.components
      .map((n: number) =>
        Math.round(n * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function luminance(hex: string): number {
  const channel = (i: number): number => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

const brands = parseBrands(await readJson(manifest));
const names = [...new Set(brands.flatMap(({ Light, Dark }) => [Light, Dark]))];
const unlisted = (await readdir(new URL("tokens/", root))).filter(
  (file) => file.endsWith(".json") && file !== manifest && !names.includes(file.slice(0, -5)),
);
if (unlisted.length > 0) {
  throw new Error(`Theme files missing from ${manifest}: ${unlisted.join(", ")}`);
}

for (const name of names) {
  const tokens = (await readJson(`${name}.json`)) as Record<
    string,
    { $type: string; $value: unknown }
  >;
  const sd = new StyleDictionary({ tokens, platforms: { output: { transforms: [] } } });
  const dictionary = await sd.getPlatformTokens("output");
  const values: Record<string, string> = {};
  for (const token of dictionary.allTokens) {
    const key = token.path.join(".");
    if (!keys.includes(key as (typeof keys)[number]) || token.$type !== "color" || key in values) {
      throw new Error(`Unsupported token: ${name}.${key}`);
    }
    values[key] = color(token.$value, `${name}.${key}`);
  }
  if (Object.keys(values).length !== keys.length || keys.some((key) => !(key in values))) {
    throw new Error(`Missing token in ${name}`);
  }
  for (const [foreground, background] of [
    ["text", "surface"],
    ["text", "panel"],
    ["muted", "surface"],
    ["muted", "panel"],
    ["onAccent", "accent"],
    ["danger", "panel"],
  ] as const) {
    const fg = values[foreground],
      bg = values[background];
    if (fg === undefined || bg === undefined) {
      throw new Error(`Missing contrast color in ${name}`);
    }
    const a = luminance(fg),
      b = luminance(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) {
      throw new Error(`${name}: ${foreground}/${background} contrast ${ratio.toFixed(2)} < 4.5`);
    }
  }
  themes[name] = Object.fromEntries(keys.map((key) => [key, values[key] as string]));
}

const themeSource = names
  .map((name) => {
    const colors = keys.map((key) => `    ${key}: ${JSON.stringify(themes[name]?.[key])},`);
    return `  ${name}: {\n${colors.join("\n")}\n  },`;
  })
  .join("\n");
const brandSource = brands
  .map(({ id, label, Light, Dark }) => {
    const fields = Object.entries({ label, Light, Dark }).map(
      ([key, value]) => `    ${key}: ${JSON.stringify(value)},`,
    );
    return `  ${id}: {\n${fields.join("\n")}\n  },`;
  })
  .join("\n");
const output = `// Generated by scripts/tokens/generate-themes.ts. Do not edit.
export const themes = {
${themeSource}
} as const;

export const brands = {
${brandSource}
} as const;

export const defaultBrand = ${JSON.stringify(brands[0]?.id)};
`;
const destination = fileURLToPath(new URL("apps/universal/src/theme/tokens.ts", root));
if (process.argv.includes("--check")) {
  if ((await readFile(destination, "utf8")) !== output) {
    throw new Error("Generated themes are stale. Run the theme generator.");
  }
} else {
  await writeFile(destination, output);
}
