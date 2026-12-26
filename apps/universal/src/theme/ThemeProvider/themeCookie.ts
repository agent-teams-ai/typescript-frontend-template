import { productIdentity } from "../../productIdentity.ts";
import { formatChoice, parseChoice, type ThemeChoice } from "./themeChoices.ts";

export const themeCookieName = `${productIdentity.id}-${productIdentity.channel}-theme-choice`;
const lifetimeSeconds = 60 * 60 * 24 * 365;

export function readThemeCookie(header: string | null): ThemeChoice {
  const prefix = `${themeCookieName}=`;
  const pair = header?.split(";").find((part) => part.trimStart().startsWith(prefix));
  return parseChoice(pair?.trim().slice(prefix.length));
}

export function formatThemeCookie(choice: ThemeChoice, secure: boolean): string {
  return [
    `${themeCookieName}=${formatChoice(choice)}`,
    "Path=/",
    `Max-Age=${lifetimeSeconds}`,
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}
