import type { Metadata } from "expo-router/server";
import { useRouter } from "expo-router";
import { Button, ScrollView, Text, YStack } from "tamagui";
import { ThemeControls } from "../src/components/ThemeControls/ThemeControls";

export function generateMetadata(): Metadata {
  return { title: "Appearance — Document Studio" };
}
export default function Appearance() {
  const router = useRouter();
  return (
    <ScrollView backgroundColor="surface">
      <YStack role="main" padding={24} gap={20}>
        <Text color="text" fontSize={24}>
          Appearance
        </Text>
        <ThemeControls />
        <Button
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace("/");
            }
          }}
        >
          Back to document
        </Button>
      </YStack>
    </ScrollView>
  );
}
