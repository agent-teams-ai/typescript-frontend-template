import type { ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollView, YStack } from "tamagui";

/** Owns the page landmark, system bar insets and reachability of controls above the keyboard. */
export function Screen({ gap, children }: { readonly gap: number; readonly children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    // The top inset stays outside the scroll area, so content never slides under the status bar.
    <YStack flex={1} backgroundColor="surface" paddingTop={insets.top}>
      <ScrollView
        flex={1}
        contentContainerStyle={{ flexGrow: 1 }}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <YStack
          role="main"
          width="100%"
          maxWidth={1040}
          alignSelf="center"
          paddingTop={32}
          paddingBottom={32 + insets.bottom}
          paddingLeft={24 + insets.left}
          paddingRight={24 + insets.right}
          gap={gap}
        >
          {children}
        </YStack>
      </ScrollView>
    </YStack>
  );
}
