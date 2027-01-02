import { useEffect, useRef, useState } from "react";
import { Button } from "@agent-teams/ui-tamagui";
import { Text } from "tamagui";
import type { DocumentUpdatePort } from "./documentUpdatePort";

/** Explicit product commands; the receipt always belongs to the original attempt. */
export function DocumentUpdateControls({ updates }: { readonly updates: DocumentUpdatePort }) {
  return updates.mode === "disabled" ? (
    <Text>Live replacement is disabled for this build.</Text>
  ) : (
    <EnabledDocumentUpdateControls updates={updates} />
  );
}

function EnabledDocumentUpdateControls({ updates }: { readonly updates: DocumentUpdatePort }) {
  const [status, setStatus] = useState("No update requested.");
  const [attempt, setAttempt] = useState("");
  const [current, setCurrent] = useState(() => updates.current());
  const [adoption, setAdoption] = useState("");
  const alive = useRef(false);
  const sequence = useRef(0);
  useEffect(() => {
    alive.current = true;
    setCurrent(updates.current());
    setAttempt("");
    setAdoption("");
    setStatus("No update requested.");
    return () => {
      alive.current = false;
      sequence.current++;
    };
  }, [updates]);
  const write = (token: number, text: string) => {
    if (alive.current && token === sequence.current) {
      setStatus(text);
    }
  };
  const inspect = async (token: number) => {
    const result = await updates.observe();
    if (result.status === "unknown") {
      write(token, "Update outcome unknown. Reconcile this attempt before another update.");
      return;
    }
    if (result.status === "committed") {
      if (alive.current && token === sequence.current) {
        setCurrent(result.current);
        setAdoption(
          result.adoption.status === "observed"
            ? `Generation answered read: ${result.adoption.generationId}`
            : "The new generation has not answered a verification read.",
        );
      }
      write(
        token,
        result.outstandingHolds === 0
          ? "Update committed and settled; receipt confirmed."
          : "Update committed; cleanup or authority work remains.",
      );
    } else if (result.status === "not-confirmed") {
      write(token, `Update not confirmed: ${result.publication}. Preserve the original attempt.`);
    } else {
      write(
        token,
        "Update outcome unknown. Preserve the attempt ID; automatic recovery without a handle is unavailable.",
      );
    }
  };
  const start = (target: "update" | "rollback") => {
    const token = ++sequence.current;
    const result = updates.start(target);
    if (result.status === "refused") {
      write(token, `Update refused: ${result.reason}.`);
      return;
    }
    setAttempt(result.attemptId);
    setAdoption("");
    if (result.status === "unknown") {
      write(
        token,
        "Update outcome unknown. Preserve the attempt ID; automatic recovery without a handle is unavailable.",
      );
      return;
    }
    write(token, "Update in progress.");
    void inspect(token).catch(() => {
      write(
        token,
        "Update outcome unknown. Preserve the attempt ID; automatic recovery without a handle is unavailable.",
      );
    });
  };
  const reconcile = () => {
    const token = ++sequence.current;
    void updates.reconcile().then(
      (result) => {
        if (result.status === "reconciled") {
          if (result.current !== undefined && alive.current && token === sequence.current) {
            setCurrent(result.current);
          }
          write(
            token,
            `Reconciled publication: ${result.publication}; outstanding holds: ${result.outstandingHolds}.`,
          );
        } else if (result.status === "original") {
          write(
            token,
            result.disposition === undefined
              ? "Original attempt remains unknown; new updates remain blocked."
              : `Original attempt: ${result.disposition}. New updates remain blocked; automatic recovery is unavailable.`,
          );
        } else {
          write(token, "No reconciliation handle is available.");
        }
        return null;
      },
      () => {
        write(token, "Reconciliation failed; preserve the original attempt.");
        return null;
      },
    );
  };
  const retry = () => {
    const token = ++sequence.current;
    void updates.retryCleanup().then(
      (result) => {
        write(
          token,
          result.status === "reconciled"
            ? `Cleanup retry: ${result.outstandingHolds} outstanding holds.`
            : "No cleanup handle is available.",
        );
        return null;
      },
      () => {
        write(token, "Cleanup retry failed; preserve the original attempt.");
        return null;
      },
    );
  };
  return (
    <>
      <Text testID="document-update-status">{status}</Text>
      <Text testID="document-update-attempt">{attempt}</Text>
      <Text testID="document-update-current">{current}</Text>
      <Text testID="document-update-adoption">{adoption}</Text>
      <Button
        label="Apply approved Document update"
        onPress={() => {
          start("update");
        }}
      />
      <Button
        label="Roll back Document update"
        onPress={() => {
          start("rollback");
        }}
      />
      <Button label="Inspect or reconcile update" disabled={!attempt} onPress={reconcile} />
      <Button label="Retry update cleanup" disabled={!attempt} onPress={retry} />
    </>
  );
}
