import { StatusBar } from "expo-status-bar";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { TamaguiProvider } from "tamagui";
import { config } from "../../../tamagui-config";
import {
  defaultChoice,
  resolveMode,
  resolveTheme,
  type Appearance,
  type Brand,
  type ThemeChoice,
} from "./themeChoices";
import { readRequestChoice, rememberChoice, RequestChoice } from "./themeRequest";
import { installThemeStyles } from "./themeStyles";
import { useSystemScheme } from "./useSystemScheme";

const stylesInstalled = installThemeStyles(() => config.getCSS());

interface ThemeSelection extends ThemeChoice {
  readonly setBrand: (value: Brand) => void;
  readonly setAppearance: (value: Appearance) => void;
}
const Context = createContext<ThemeSelection | null>(null);

export function ThemeProvider({ children }: { readonly children: ReactNode }) {
  const [requested] = useState(readRequestChoice);
  const [choice, setChoice] = useState(requested ?? defaultChoice);
  const system = useSystemScheme();
  const value = useMemo(() => {
    const choose = (next: ThemeChoice) => {
      setChoice(next);
      rememberChoice(next);
    };
    return {
      ...choice,
      setBrand: (brand: Brand) => {
        choose({ ...choice, brand });
      },
      setAppearance: (appearance: Appearance) => {
        choose({ ...choice, appearance });
      },
    };
  }, [choice]);
  return (
    <TamaguiProvider
      config={config}
      disableInjectCSS={stylesInstalled}
      defaultTheme={resolveTheme(choice.brand, choice.appearance, system)}
    >
      <RequestChoice choice={requested} />
      <StatusBar style={resolveMode(choice.appearance, system) === "Dark" ? "light" : "dark"} />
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
