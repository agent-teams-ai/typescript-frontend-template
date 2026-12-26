import { Text, XStack, YStack } from "tamagui";
import { appearances, brandKeys, brands } from "../../theme/ThemeProvider/themeChoices";
import { useThemeSelection } from "../../theme/ThemeProvider/ThemeProvider";
import { ChoiceButton } from "../ChoiceButton/ChoiceButton";

export function ThemeControls() {
  const { brand, appearance, setBrand, setAppearance } = useThemeSelection();
  return (
    <YStack gap={8}>
      <Text color="muted" fontSize={12} fontWeight="600">
        PERSONALIZE YOUR SPACE
      </Text>
      <XStack gap={8} flexWrap="wrap">
        <XStack testID="brand-options" flexShrink={1} gap={8} flexWrap="wrap">
          {brandKeys.map((value) => (
            <ChoiceButton
              key={value}
              label={brands[value].label}
              selected={brand === value}
              onPress={() => {
                setBrand(value);
              }}
            />
          ))}
        </XStack>
        <XStack testID="appearance-options" flexShrink={1} gap={8} flexWrap="wrap">
          {appearances.map((value) => (
            <ChoiceButton
              key={value}
              label={value}
              selected={appearance === value}
              onPress={() => {
                setAppearance(value);
              }}
            />
          ))}
        </XStack>
      </XStack>
    </YStack>
  );
}
