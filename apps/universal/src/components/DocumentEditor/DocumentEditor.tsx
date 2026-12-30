import { Button, TextField, type TextFieldHandle } from "@agent-teams/ui-tamagui";
import { Link } from "expo-router";
import { useEffect, useRef } from "react";
import { Text, XStack, YStack } from "tamagui";
import { LargeText } from "../LargeText/LargeText";
import { Screen } from "../Screen/Screen";
import { WorkspaceHeader } from "../WorkspaceHeader/WorkspaceHeader";
import { ThemeControls } from "../ThemeControls/ThemeControls";
import { DocumentRecovery } from "../DocumentRecovery/DocumentRecovery";
import { useDocumentSession } from "../DocumentSession/DocumentSession";

export function DocumentEditor() {
  const { title, setTitle, confirmed, error, phase, save, canSave } = useDocumentSession();
  const saving = phase === "saving";
  const editable = phase === "ready" || phase === "busy" || phase === "unknown";
  const invalidTitle = phase === "ready" ? error : "";
  const titleField = useRef<TextFieldHandle>(null);
  useEffect(() => {
    if (invalidTitle) {
      titleField.current?.focus();
    }
  }, [invalidTitle]);
  const submit = () => {
    void save();
  };
  return (
    <Screen gap={40}>
      <WorkspaceHeader />
      <XStack gap={20} flexWrap="wrap" alignItems="stretch">
        <YStack
          flexGrow={1}
          flexShrink={1}
          flexBasis={360}
          backgroundColor="panel"
          borderColor="border"
          borderWidth={1}
          borderRadius={20}
          padding={24}
          gap={18}
        >
          <YStack gap={5}>
            <LargeText role="heading" fontSize={20} fontWeight="700">
              Document details
            </LargeText>
            <Text color="muted" fontSize={14}>
              Edit the title and save your changes.
            </Text>
          </YStack>
          <TextField
            ref={titleField}
            testID="document-title"
            size="lg"
            label="Document title"
            value={title}
            onChange={setTitle}
            onSubmit={submit}
            error={invalidTitle}
            disabled={!editable && !saving}
            placeholder="e.g. A fresh perspective"
          />
          {!!error && phase !== "ready" && (
            <Text testID="document-problem" accessibilityRole="alert" color="danger">
              {error}
            </Text>
          )}
          <Button
            testID="save-document"
            size="lg"
            tone="primary"
            label="Save document"
            pending={saving}
            disabled={!canSave && !saving}
            onPress={submit}
          />
          <DocumentRecovery />
          <Text color="muted" fontSize={12}>
            Changes are stored only for this session and are lost on restart.
          </Text>
        </YStack>
        <YStack
          flexGrow={1}
          flexShrink={1}
          flexBasis={300}
          backgroundColor="panel"
          borderColor="border"
          borderWidth={1}
          borderRadius={20}
          padding={24}
          gap={18}
        >
          <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={8}>
            <LargeText role="heading" fontSize={20} fontWeight="700">
              Preview
            </LargeText>
            <Text testID="preview-live" color="text" fontSize={12} fontWeight="700">
              LIVE
            </Text>
          </XStack>
          <YStack
            backgroundColor="surface"
            borderColor="border"
            borderWidth={1}
            borderRadius={14}
            padding={22}
            minHeight={152}
            justifyContent="space-between"
            gap={20}
          >
            <Text color="muted" fontSize={12} fontWeight="700">
              DOCUMENT
            </Text>
            <LargeText testID="document-preview" fontSize={24} fontWeight="700">
              {title.trim() || "Untitled document"}
            </LargeText>
            <Text testID="document-revision" color="muted" fontSize={13}>
              Revision {confirmed.status === "found" ? confirmed.document.revision : 0}
            </Text>
          </YStack>
          <Text color="muted" fontSize={13}>
            Your preview updates as you type. Save to create a new revision.
          </Text>
        </YStack>
      </XStack>
      <ThemeControls />
      <Link href="/appearance">
        <Text testID="appearance-link" color="text" textDecorationLine="underline">
          Appearance settings
        </Text>
      </Link>
    </Screen>
  );
}
