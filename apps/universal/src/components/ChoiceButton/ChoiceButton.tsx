import { Button } from "tamagui";

interface ChoiceButtonProps {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
}

/** One option of a set. Hover and press keep the colors that the label contrast was checked with. */
export function ChoiceButton({ label, selected, onPress }: ChoiceButtonProps) {
  return (
    <Button
      size="sm"
      accessibilityRole="button"
      accessibilityState={{ selected }}
      aria-pressed={selected}
      onPress={onPress}
      backgroundColor={
        selected ? "accent hover:accent press:accent" : "panel hover:surface press:surface"
      }
      color={selected ? "onAccent" : "text"}
      borderWidth={1}
      borderColor="border"
    >
      {label}
    </Button>
  );
}
