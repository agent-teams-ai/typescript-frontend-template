import { Button } from "@agent-teams/ui-tamagui";

interface ChoiceButtonProps {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
}

/** One option of a set. The tone shows the chosen one, `aria-pressed` reports it to a screen reader. */
export function ChoiceButton({ label, selected, onPress }: ChoiceButtonProps) {
  return (
    <Button
      size="lg"
      tone={selected ? "primary" : "neutral"}
      aria-pressed={selected}
      label={label}
      onPress={onPress}
    />
  );
}
