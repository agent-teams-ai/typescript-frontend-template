import { createUiConfig } from "@agent-teams/ui-tamagui/config";
import { createTamagui } from "tamagui";
import { themes } from "./src/theme/tokens";

const base = createUiConfig({ themes });

export const config = createTamagui({
  ...base,
  settings: { ...base.settings, onlyAllowShorthands: false },
});
type AppConfig = typeof config;
declare module "tamagui" {
  interface TamaguiCustomConfig extends AppConfig {}
}
