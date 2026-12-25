import { Button } from "@agent-teams/ui-tamagui";
import type { Metadata } from "expo-router/server";
import { useRouter } from "expo-router";
import { LargeText } from "../src/components/LargeText/LargeText";
import { Screen } from "../src/components/Screen/Screen";
import { ThemeControls } from "../src/components/ThemeControls/ThemeControls";

export function generateMetadata(): Metadata {
  return { title: "Appearance — Document Studio" };
}
export default function Appearance() {
  const router = useRouter();
  return (
    <Screen gap={20}>
      <LargeText role="heading" fontSize={24}>
        Appearance
      </LargeText>
      <ThemeControls />
      <Button
        size="lg"
        label="Back to document"
        onPress={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace("/");
          }
        }}
      />
    </Screen>
  );
}
