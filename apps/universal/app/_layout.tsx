import { useEffect, useState, useSyncExternalStore } from "react";
import { Stack } from "expo-router";
import { Button } from "@agent-teams/ui-tamagui";
import { Text } from "tamagui";
import { createDocumentApi } from "../composition/createDocumentApi";
import { createDocumentSessionOwner } from "../composition/DocumentSessionOwner";
import { DocumentSession } from "../src/components/DocumentSession/DocumentSession";
import { ThemeProvider } from "../src/theme/ThemeProvider/ThemeProvider";

type Composition = Awaited<ReturnType<typeof createDocumentApi>>;
const documentOwner = createDocumentSessionOwner(createDocumentApi);

export default function RootLayout() {
  const [composition, setComposition] = useState<Composition | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ownership = useSyncExternalStore(
    documentOwner.subscribe,
    documentOwner.getSnapshot,
    documentOwner.getServerSnapshot,
  );

  useEffect(() => {
    setComposition(null);
    setFailed(false);
    return documentOwner.start(setComposition, () => {
      setFailed(true);
    });
  }, [attempt, ownership.recoveryRevision]);

  return (
    <ThemeProvider>
      <DocumentSession document={composition?.document ?? null} views={composition?.views ?? null}>
        <Stack screenOptions={{ headerShown: false }} />
      </DocumentSession>
      {ownership.status !== "available" ? (
        <>
          <Text>Document cleanup is incomplete. Retry cleanup before starting a new session.</Text>
          <Button
            label="Retry cleanup"
            disabled={ownership.status === "recovering"}
            onPress={() => {
              void documentOwner.retryCleanup();
            }}
          />
        </>
      ) : failed ? (
        <>
          <Text>Could not start the document. Try again.</Text>
          <Button
            label="Retry"
            onPress={() => {
              setAttempt((value) => value + 1);
            }}
          />
        </>
      ) : !composition ? (
        <Text>Loading document…</Text>
      ) : null}
    </ThemeProvider>
  );
}
