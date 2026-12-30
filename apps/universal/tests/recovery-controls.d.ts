/** Types for the DOM primitives supplied by recovery-render.test.ts, not the production UI. */
import type { ReactNode } from "react";

export function Button(props: {
  readonly label: string;
  readonly size: "lg";
  readonly onPress: () => void;
}): ReactNode;

export function Text(props: {
  readonly children?: ReactNode;
  readonly testID?: string;
}): ReactNode;

export function YStack(props: { readonly children?: ReactNode; readonly gap?: number }): ReactNode;
