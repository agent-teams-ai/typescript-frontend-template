import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { TamaguiProvider } from "tamagui";
import { config } from "../../../tamagui-config";
import { defaultBrand, resolveTheme, type Appearance, type Brand } from "./themeChoices";
import { installThemeStyles } from "./themeStyles";

const stylesInstalled = installThemeStyles(() => config.getCSS());

interface ThemeSelection {
  readonly brand: Brand;
  readonly appearance: Appearance;
  readonly setBrand: (value: Brand) => void;
  readonly setAppearance: (value: Appearance) => void;
}
const Context = createContext<ThemeSelection | null>(null);

export function ThemeProvider({ children }: { readonly children: ReactNode }) {
  const [brand, setBrand] = useState<Brand>(defaultBrand);
  const [appearance, setAppearance] = useState<Appearance>("Light");
  const system = useColorScheme();
  const value = useMemo(
    () => ({ brand, appearance, setBrand, setAppearance }),
    [brand, appearance],
  );
  return (
    <TamaguiProvider
      config={config}
      disableInjectCSS={stylesInstalled}
      defaultTheme={resolveTheme(brand, appearance, system)}
    >
      <Context.Provider value={value}>{children}</Context.Provider>
    </TamaguiProvider>
  );
}

export function useThemeSelection(): ThemeSelection {
  const value = useContext(Context);
  if (!value) {
    throw new Error("ThemeProvider is missing");
  }
  return value;
}
