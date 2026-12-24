import { Input } from "tamagui";
import { isSubmitKey } from "./isSubmitKey";
import type { SubmitInputProps } from "./submitInputProps";

/** Tamagui's web onSubmitEditing also fires while an IME composition is being confirmed. */
export function SubmitInput({ onSubmit, ...props }: SubmitInputProps) {
  return (
    <Input
      {...props}
      enterKeyHint="done"
      onKeyDown={(event) => {
        if (isSubmitKey(event.nativeEvent)) {
          onSubmit();
        }
      }}
    />
  );
}
