const elementId = "theme-styles";

/**
 * Fills an empty style element through CSSOM, so a host policy can refuse inline style text.
 * Returns false while rendering HTML on a server, where the provider must emit the CSS itself.
 */
export function installThemeStyles(readCss: () => string): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  // Pre-rendered HTML already contains the provider's stylesheet.
  if (document.querySelector('style[data-href~="tamagui-css"]') !== null) {
    return true;
  }
  document.getElementById(elementId)?.remove();
  const element = document.createElement("style");
  element.id = elementId;
  // The first position keeps later component styles above the theme defaults.
  document.head.prepend(element);
  if (element.sheet === null) {
    throw new Error("The host policy must allow empty style elements");
  }
  const parsed = new CSSStyleSheet();
  parsed.replaceSync(readCss());
  for (const [index, rule] of [...parsed.cssRules].entries()) {
    element.sheet.insertRule(rule.cssText, index);
  }
  return true;
}
