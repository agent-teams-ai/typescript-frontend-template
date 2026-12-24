import { createV6Config } from "@tamagui/config/v6";
import { createTamagui } from "tamagui";
import { themes } from "./src/theme/tokens";

const base = createV6Config({ themes });
export const config = createTamagui({
  ...base,
  settings: { ...base.settings, onlyAllowShorthands: false },
});
type AppConfig = typeof config;
declare module "tamagui" {
  interface TamaguiCustomConfig extends AppConfig {}
}
