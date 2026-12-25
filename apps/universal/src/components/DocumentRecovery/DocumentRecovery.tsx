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
  if (phase === "conflict" || phase === "unknown") {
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
        <Button size="lg" label="Use latest" onPress={useLatest} />
        <Button size="lg" label="Keep editing my draft" onPress={keepEditing} />
      </YStack>
    );
  }
  return null;
}
