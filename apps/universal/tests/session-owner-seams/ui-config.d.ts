export function createUiConfig(options: {
  readonly themes: Record<string, Record<string, string>>;
}): { readonly settings: Record<string, unknown> };
