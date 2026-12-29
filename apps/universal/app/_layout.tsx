import { useEffect, useState } from "react";
import { Stack } from "expo-router";
import { Button } from "@agent-teams/ui-tamagui";
import { Text } from "tamagui";
import { createDocumentApi } from "../composition/createDocumentApi";
import { startDocumentSession } from "../composition/startDocumentSession";
import { DocumentSession } from "../src/components/DocumentSession/DocumentSession";
import { ThemeProvider } from "../src/theme/ThemeProvider/ThemeProvider";

type Composition = Awaited<ReturnType<typeof createDocumentApi>>;

export default function RootLayout() {
  const [composition, setComposition] = useState<Composition | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setComposition(null);
    setFailed(false);
    return startDocumentSession(
      createDocumentApi,
      setComposition,
      () => {
        setFailed(true);
      },
      (error) => {
        console.error("Document cleanup failed", error);
      },
    );
  }, [attempt]);

  return (
    <ThemeProvider>
      <DocumentSession document={composition?.document ?? null} views={composition?.views ?? null}>
        <Stack screenOptions={{ headerShown: false }} />
      </DocumentSession>
      {failed ? (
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
