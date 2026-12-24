import { Button, Text, YStack } from "tamagui";
import { useDocumentSession } from "../DocumentSession/DocumentSession";

export function DocumentRecovery() {
  const { phase, latest, retry, review, useLatest, keepEditing } = useDocumentSession();
  if (phase === "loading") {
    return <Text>Loading document…</Text>;
  }
  if (phase === "read-error") {
    return (
      <Button
        onPress={() => {
          void retry();
        }}
      >
        Retry loading
      </Button>
    );
  }
  if (phase === "conflict" || phase === "unknown") {
    return (
      <Button
        onPress={() => {
          void review();
        }}
      >
        Review latest version
      </Button>
    );
  }
  if (phase === "reviewing") {
    return <Text>Loading the latest version…</Text>;
  }
  if (phase === "review") {
    return (
      <YStack gap={8}>
        <Text testID="latest-document">
          Latest: {latest?.title ?? "No document"} (revision {latest?.revision ?? 0})
        </Text>
        <Button onPress={useLatest}>Use latest</Button>
        <Button onPress={keepEditing}>Keep editing my draft</Button>
      </YStack>
    );
  }
  return null;
}
