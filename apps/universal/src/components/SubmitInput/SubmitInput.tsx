import { Input } from "tamagui";
import type { SubmitInputProps } from "./submitInputProps";

/** The native text system confirms composition before it reports a submit action. */
export function SubmitInput({ onSubmit, ...props }: SubmitInputProps) {
  return <Input {...props} returnKeyType="done" onSubmitEditing={onSubmit} />;
}
