import { Button, Text, XStack, YStack } from "tamagui";
import { appearances, brandKeys, brands } from "../../theme/ThemeProvider/themeChoices";
import { useThemeSelection } from "../../theme/ThemeProvider/ThemeProvider";

export function ThemeControls() {
  const { brand, appearance, setBrand, setAppearance } = useThemeSelection();
  return (
    <YStack gap={8}>
      <Text color="muted" fontSize={12} fontWeight="600">
        PERSONALIZE YOUR SPACE
      </Text>
      <XStack gap={8} flexWrap="wrap">
        {brandKeys.map((value) => (
          <Button
            key={value}
            size="sm"
            accessibilityRole="button"
            accessibilityState={{ selected: brand === value }}
            aria-pressed={brand === value}
            onPress={() => {
              setBrand(value);
            }}
            backgroundColor={brand === value ? "accent" : "panel"}
            color={brand === value ? "onAccent" : "text"}
            borderWidth={1}
            borderColor="border"
          >
            {brands[value].label}
          </Button>
        ))}
        {appearances.map((value) => (
          <Button
            key={value}
            size="sm"
            accessibilityRole="button"
            accessibilityState={{ selected: appearance === value }}
            aria-pressed={appearance === value}
            onPress={() => {
              setAppearance(value);
            }}
            backgroundColor={appearance === value ? "accent" : "panel"}
            color={appearance === value ? "onAccent" : "text"}
            borderWidth={1}
            borderColor="border"
          >
            {value}
          </Button>
        ))}
      </XStack>
    </YStack>
  );
}
