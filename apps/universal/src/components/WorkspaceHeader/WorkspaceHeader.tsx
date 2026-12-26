import { Text, XStack, YStack } from "tamagui";
import { productIdentity } from "../../productIdentity";
import { LargeText } from "../LargeText/LargeText";

export function WorkspaceHeader() {
  return (
    <>
      <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={12}>
        <XStack gap={10} alignItems="center" flexShrink={1}>
          <YStack
            width={34}
            height={34}
            borderRadius={10}
            backgroundColor="accent"
            alignItems="center"
            justifyContent="center"
          >
            <Text color="onAccent" fontWeight="800" allowFontScaling={false}>
              D
            </Text>
          </YStack>
          <LargeText fontSize={18} fontWeight="800" flexShrink={1}>
            {productIdentity.name}
          </LargeText>
        </XStack>
        <Text color="muted" fontSize={12}>
          A little space for your ideas
        </Text>
      </XStack>
      <YStack gap={10} maxWidth={680}>
        <Text
          testID="workspace-label"
          color="text"
          fontSize={12}
          fontWeight="800"
          letterSpacing={1}
        >
          YOUR WORKSPACE
        </Text>
        <LargeText
          role="heading"
          fontSize={36}
          maxFontSizeMultiplier={1.5}
          lineHeight={1.2}
          fontWeight="800"
        >
          Give your ideas a name.
        </LargeText>
        <Text color="muted" fontSize={16} lineHeight={1.5}>
          A clear title is the beginning of something good. Make it yours and see it come to life.
        </Text>
      </YStack>
    </>
  );
}
