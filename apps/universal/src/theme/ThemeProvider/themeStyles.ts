/** Native renderers read theme values directly and have no document stylesheet. */
export function installThemeStyles(_readCss: () => string): boolean {
  return false;
}
