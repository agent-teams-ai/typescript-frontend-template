import { installThemeStyles } from "@agent-teams/ui-tamagui/styles";
import { StatusBar } from "expo-status-bar";
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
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
import { themeNamespace } from "./themeNamespace";
import { readRequestChoice, rememberChoice, RequestChoice } from "./themeRequest";
import { useSystemScheme } from "./useSystemScheme";

const stylesInstalled = installThemeStyles(themeNamespace, () => config.getCSS());

interface ThemeSelection extends ThemeChoice {
  readonly setBrand: (value: Brand) => void;
  readonly setAppearance: (value: Appearance) => void;
}
const Context = createContext<ThemeSelection | null>(null);

export function ThemeProvider({ children }: { readonly children: ReactNode }) {
  const [requested] = useState(readRequestChoice);
  const [choice, setChoice] = useState(requested ?? defaultChoice);
  const latest = useRef(choice);
  const system = useSystemScheme();
  const setters = useMemo(() => {
    // Two changes can arrive before the next render, so each one builds on the latest choice.
    const change = (part: Partial<ThemeChoice>) => {
      latest.current = { ...latest.current, ...part };
      setChoice(latest.current);
      rememberChoice(latest.current);
    };
    return {
      setBrand: (brand: Brand) => {
        change({ brand });
      },
      setAppearance: (appearance: Appearance) => {
        change({ appearance });
      },
    };
  }, []);
  const value = useMemo(() => ({ ...choice, ...setters }), [choice, setters]);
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
