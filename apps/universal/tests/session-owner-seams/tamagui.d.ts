import type { ReactNode } from "react";
export function Text(props: { readonly children?: ReactNode; readonly testID?: string }): ReactNode;
export function TamaguiProvider(props: {
  readonly children?: ReactNode;
  readonly config: { getCSS(): string };
  readonly disableInjectCSS: boolean;
  readonly defaultTheme: string;
}): ReactNode;
export function createTamagui(config: { readonly settings: Record<string, unknown> }): {
  getCSS(): string;
};
export interface TamaguiCustomConfig {}
