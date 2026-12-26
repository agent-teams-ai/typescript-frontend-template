import { requestHeaders } from "expo-server";
import { formatChoice, parseChoice, type ThemeChoice } from "./themeChoices";
import { formatThemeCookie, readThemeCookie, themeCookieName } from "./themeCookie";
import { themeNamespace } from "./themeNamespace";

const metaName = themeCookieName;

function findRecordedChoice() {
  return document.querySelector<HTMLMetaElement>(`meta[name="${metaName}"]`);
}

function readRequestCookie(): string | null | undefined {
  try {
    return requestHeaders().get("cookie");
  } catch {
    // Static export renders outside of a request, and expo-server reports that only by throwing.
    return undefined;
  }
}

/**
 * Returns the visitor's choice when the page was rendered for one request, otherwise null.
 * The browser repeats the choice recorded in the HTML instead of reading the cookie again,
 * because another tab may already have changed the cookie.
 */
export function readRequestChoice(): ThemeChoice | null {
  if (typeof document === "undefined") {
    const cookie = readRequestCookie();
    return cookie === undefined ? null : readThemeCookie(cookie);
  }
  const recorded = findRecordedChoice();
  return recorded === null ? null : parseChoice(recorded.content);
}

/** A page shared by all visitors has no server that could read the cookie, so none is stored. */
export function rememberChoice(choice: ThemeChoice): void {
  if (findRecordedChoice() !== null) {
    document.cookie = formatThemeCookie(choice, window.location.protocol === "https:");
  }
}

/** React places the element in the document head and matches it again during hydration. */
export function RequestChoice({ choice }: { readonly choice: ThemeChoice | null }) {
  return (
    <>
      <meta name="ui-theme-owner" content={themeNamespace} />
      {choice === null ? null : <meta name={metaName} content={formatChoice(choice)} />}
    </>
  );
}
