import { Text, XStack, YStack } from "tamagui";

export function WorkspaceHeader() {
  return (
    <>
      <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={12}>
        <XStack gap={10} alignItems="center">
          <YStack
            width={34}
            height={34}
            borderRadius={10}
            backgroundColor="accent"
            alignItems="center"
            justifyContent="center"
          >
            <Text color="onAccent" fontWeight="800">
              D
            </Text>
          </YStack>
          <Text color="text" fontSize={18} fontWeight="800">
            Document Studio
          </Text>
        </XStack>
        <Text color="muted" fontSize={12}>
          A little space for your ideas
        </Text>
      </XStack>
      <YStack gap={10} maxWidth={680}>
        <Text color="accent" fontSize={12} fontWeight="800" letterSpacing={1}>
          YOUR WORKSPACE
        </Text>
        <Text color="text" fontSize={36} lineHeight={43} fontWeight="800">
          Give your ideas a name.
        </Text>
        <Text color="muted" fontSize={16} lineHeight={24}>
          A clear title is the beginning of something good. Make it yours and see it come to life.
        </Text>
      </YStack>
    </>
  );
}
