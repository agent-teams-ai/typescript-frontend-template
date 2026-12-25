import { createUiConfig } from "@agent-teams/ui-tamagui/config";
import { createTamagui } from "tamagui";
import { themes } from "./src/theme/tokens";

const base = createUiConfig({ themes });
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
