import type { InputProps } from "tamagui";

export type SubmitInputProps = Omit<
  InputProps,
  "onSubmitEditing" | "onKeyDown" | "submitBehavior"
> & {
  /** Runs for an intentional Enter or the keyboard's submit action, never for a composition commit. */
  readonly onSubmit: () => void;
};
