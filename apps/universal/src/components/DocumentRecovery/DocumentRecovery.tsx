import { Button } from "@agent-teams/ui-tamagui";
import { Text, YStack } from "tamagui";
import { useDocumentSession } from "../DocumentSession/DocumentSession";

export function DocumentRecovery() {
  const { phase, latest, retry, review, useLatest, keepEditing } = useDocumentSession();
  if (phase === "loading") {
    return <Text>Loading document…</Text>;
  }
  if (phase === "read-error") {
    return (
      <Button
        size="lg"
        label="Retry loading"
        onPress={() => {
          void retry();
        }}
      />
    );
  }
  if (phase === "unknown") {
    return (
      <Text>The save could not be confirmed. Further saves are unavailable for this session.</Text>
    );
  }
  if (phase === "conflict") {
    return (
      <Button
        size="lg"
        label="Review latest version"
        onPress={() => {
          void review();
        }}
      />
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
        <Button
          size="lg"
          label="Use latest"
          onPress={() => {
            useLatest(latest?.revision ?? 0);
          }}
        />
        <Button
          size="lg"
          label="Keep editing my draft"
          onPress={() => {
            keepEditing(latest?.revision ?? 0);
          }}
        />
      </YStack>
    );
  }
  return null;
}
