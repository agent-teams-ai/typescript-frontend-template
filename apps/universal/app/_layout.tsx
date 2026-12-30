import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Stack } from "expo-router";
import { Button } from "@agent-teams/ui-tamagui";
import { Text } from "tamagui";
import { createDocumentApi } from "../composition/createDocumentApi";
import { documentStartupPolicy } from "../composition/DocumentStartupPolicy";
import { createDocumentStartupController } from "../composition/DocumentStartupController";
import { createDocumentSessionOwner } from "../composition/DocumentSessionOwner";
import { DocumentUpdateControls } from "../src/components/DocumentUpdateControls/DocumentUpdateControls";
import { DocumentSession } from "../src/components/DocumentSession/DocumentSession";
import { ThemeProvider } from "../src/theme/ThemeProvider/ThemeProvider";

function documentRefusalMessage(code: string): string {
  switch (code) {
    case "domain-exists":
      return "A local journal already exists. Choose Open existing journal.";
    case "domain-missing":
      return "No existing journal was found. Create one only if you intend to start a new journal.";
    case "domain-busy":
      return "Another tab owns this journal. Close that tab, then choose Open existing journal.";
    case "persistence-required":
      return "Persistent browser storage is required for the local update journal.";
    case "persistence-denied":
      return "The browser did not grant persistent storage. Check its settings or use another browser.";
    case "persistence-granted":
      return "Persistent storage is available. Open the existing journal to continue.";
    case "storage-unavailable":
    case "storage-blocked":
      return "Browser storage is unavailable or blocked. Check browser storage settings before trying again.";
    case "domain-mismatch":
    case "schema-incompatible":
      return "The existing journal belongs to a different identity or format. Preserve it and investigate migration.";
    case "unsupported-origin":
      return "Open the web build over HTTPS or localhost; desktop support is not available for this mode.";
    case "authority-disabled":
      return "Updates are disabled in this journal. Preserve it and check its authority policy.";
    default:
      return "The outcome could not be confirmed. Preserve the journal and investigate before creating a new one.";
  }
}

type Composition = Awaited<ReturnType<typeof createDocumentApi>>;
let requested: "create" | "open" | undefined;
const startup = createDocumentStartupController(
  (choice) => createDocumentApi(choice),
  documentStartupPolicy.isDefinitelyMissing,
);
const documentOwner = createDocumentSessionOwner(async () => {
  if (documentStartupPolicy.requiresDecision && requested === undefined) {
    throw new Error("An explicit journal choice is required.");
  }
  const session =
    requested === undefined ? await createDocumentApi() : await startup.open(requested);
  if (documentStartupPolicy.requiresDecision) {
    requested = "open";
  }
  return session;
});

export default function RootLayout() {
  const [bound, setBound] = useState<{
    readonly session: Composition;
    readonly key: number;
  } | null>(null);
  const sessionKey = useRef(0);
  const composition = bound?.session ?? null;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<"create" | "open" | undefined>();
  const [refusal, setRefusal] = useState("");
  const [requestingStorage, setRequestingStorage] = useState(false);
  const [canCreate, setCanCreate] = useState(() => startup.canCreate());
  const ownership = useSyncExternalStore(
    documentOwner.subscribe,
    documentOwner.getSnapshot,
    documentOwner.getServerSnapshot,
  );

  useEffect(() => {
    setBound(null);
    setFailed(false);
    if (documentStartupPolicy.requiresDecision && choice === undefined) {
      return;
    }
    return documentOwner.start(
      (session) => {
        setBound({ session, key: ++sessionKey.current });
      },
      (error) => {
        setFailed(true);
        if (documentStartupPolicy.requiresDecision) {
          const code =
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            typeof error.code === "string"
              ? error.code
              : "unknown";
          setRefusal(code);
          setCanCreate(startup.canCreate());
          setChoice(undefined);
        }
      },
    );
  }, [attempt, choice, ownership.recoveryRevision]);

  return (
    <ThemeProvider>
      <DocumentSession document={composition?.document ?? null} views={composition?.views ?? null}>
        <Stack screenOptions={{ headerShown: false }} />
      </DocumentSession>
      {bound?.session.updates ? (
        <DocumentUpdateControls key={bound.key} updates={bound.session.updates} />
      ) : null}
      {documentStartupPolicy.requiresDecision &&
      choice === undefined &&
      ownership.status === "available" ? (
        <>
          <Text>Local journal identity: {documentStartupPolicy.identityLabel}</Text>
          <Text>
            Experimental mode: recovery of an uncertain update after reload is not yet available.
          </Text>
          <Text>Document data is stored in memory. The local update journal is separate.</Text>
          {refusal ? <Text>{documentRefusalMessage(refusal)}</Text> : null}
          {refusal === "persistence-required" || refusal === "persistence-denied" ? (
            <Button
              label="Request persistent storage"
              disabled={requestingStorage}
              onPress={() => {
                setRequestingStorage(true);
                const requestStorage = async () => {
                  try {
                    const granted = await documentStartupPolicy.requestPersistence();
                    setRefusal(granted ? "persistence-granted" : "persistence-denied");
                  } catch {
                    setRefusal("persistence-denied");
                  } finally {
                    setRequestingStorage(false);
                  }
                };
                void requestStorage();
              }}
            />
          ) : null}
          <Button
            label="Create local journal"
            disabled={!canCreate || requestingStorage}
            onPress={() => {
              requested = "create";
              setRefusal("");
              setChoice("create");
            }}
          />
          <Button
            label="Open existing journal"
            disabled={requestingStorage}
            onPress={() => {
              requested = "open";
              setRefusal("");
              setChoice("open");
            }}
          />
        </>
      ) : ownership.status !== "available" ? (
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
