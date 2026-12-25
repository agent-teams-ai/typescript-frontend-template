import { Text, type TextProps } from "tamagui";

/** Text of 18 points and above. Its scaling is capped, so a long word still fits a phone. */
export function LargeText(props: TextProps) {
  return <Text color="text" maxFontSizeMultiplier={2} {...props} />;
}
