import type { ThemeChoice } from "./themeChoices";

/** Native applications have no page request. Every launch starts with the default. */
export function readRequestChoice(): ThemeChoice | null {
  return null;
}

export function rememberChoice(_choice: ThemeChoice): void {}

export function RequestChoice(_props: { readonly choice: ThemeChoice | null }) {
  return null;
}
