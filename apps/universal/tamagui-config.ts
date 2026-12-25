import { createV6Config } from "@tamagui/config/v6";
import { createTamagui } from "tamagui";
import { themes } from "./src/theme/tokens";

type ThemeName = keyof typeof themes;
type Palette = (typeof themes)[ThemeName];

/** Tamagui's own component styles read these names. Product screens use the semantic roles. */
const withComponentRoles = (palette: Palette) => ({
  ...palette,
  background: palette.panel,
  "background-hover": palette.surface,
  "background-press": palette.surface,
  color: palette.text,
  "border-color": palette.border,
  "border-color-hover": palette.muted,
  "border-color-focus": palette.focus,
  "outline-color": palette.focus,
});

const base = createV6Config({
  themes: Object.fromEntries(
    Object.entries(themes).map(([name, palette]) => [name, withComponentRoles(palette)]),
  ) as Record<ThemeName, ReturnType<typeof withComponentRoles>>,
});
const { addThemeClassName: _documentClass, ...settings } = base.settings;

export const config = createTamagui({
  ...base,
  // Without a document class the provider renders the theme class itself, so server and static
  // HTML has its colors before JavaScript runs.
  settings: { ...settings, onlyAllowShorthands: false },
});
type AppConfig = typeof config;
declare module "tamagui" {
  interface TamaguiCustomConfig extends AppConfig {}
}
