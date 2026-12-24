import { Link } from "expo-router";
import { Button, ScrollView, Text, XStack, YStack } from "tamagui";
import { WorkspaceHeader } from "../WorkspaceHeader/WorkspaceHeader";
import { ThemeControls } from "../ThemeControls/ThemeControls";
import { SubmitInput } from "../SubmitInput/SubmitInput";
import { DocumentRecovery } from "../DocumentRecovery/DocumentRecovery";
import { useDocumentSession } from "../DocumentSession/DocumentSession";

export function DocumentEditor() {
  const { title, setTitle, saved, error, phase, save } = useDocumentSession();
  const saving = phase === "saving";
  const editable = phase === "ready";
  return (
    <ScrollView backgroundColor="surface" flex={1} contentContainerStyle={{ flexGrow: 1 }}>
      <YStack
        role="main"
        width="100%"
        maxWidth={1040}
        alignSelf="center"
        paddingHorizontal={24}
        paddingVertical={32}
        gap={40}
      >
        <WorkspaceHeader />
        <XStack gap={20} flexWrap="wrap" alignItems="stretch">
          <YStack
            flexGrow={1}
            flexBasis={360}
            backgroundColor="panel"
            borderColor="border"
            borderWidth={1}
            borderRadius={20}
            padding={24}
            gap={18}
          >
            <YStack gap={5}>
              <Text color="text" fontSize={20} fontWeight="700">
                Document details
              </Text>
              <Text color="muted" fontSize={14}>
                Edit the title and save your changes.
              </Text>
            </YStack>
            <YStack gap={8}>
              <Text color="text" fontWeight="700">
                Document title
              </Text>
              <SubmitInput
                testID="document-title"
                disabled={!editable && !saving}
                readOnly={saving}
                accessibilityLabel="Document title"
                aria-label="Document title"
                aria-invalid={!!error && phase === "ready"}
                aria-describedby={error && phase === "ready" ? "document-error" : undefined}
                value={title}
                onChangeText={(value) => {
                  if (editable) {
                    setTitle(value);
                  }
                }}
                onSubmit={() => {
                  void save();
                }}
                placeholder="e.g. A fresh perspective"
                placeholderTextColor="muted"
                backgroundColor="surface"
                color="text"
                borderColor="border"
              />
            </YStack>
            {!!error && (
              <Text
                nativeID="document-error"
                testID="save-error"
                accessibilityRole="alert"
                color="danger"
              >
                {error}
              </Text>
            )}
            <Button
              testID="save-document"
              accessibilityLabel="Save document"
              disabled={!editable || title.trim() === saved?.title}
              opacity={!editable || title.trim() === saved?.title ? 0.55 : 1}
              onPress={save}
              backgroundColor="accent"
              color="onAccent"
              fontWeight="700"
            >
              {saving ? "Saving…" : "Save document"}
            </Button>
            <DocumentRecovery />
            <Text color="muted" fontSize={12}>
              Changes are stored only for this session and are lost on restart.
            </Text>
          </YStack>
          <YStack
            flexGrow={1}
            flexBasis={300}
            backgroundColor="panel"
            borderColor="border"
            borderWidth={1}
            borderRadius={20}
            padding={24}
            gap={18}
          >
            <XStack justifyContent="space-between" alignItems="center">
              <Text color="text" fontSize={20} fontWeight="700">
                Preview
              </Text>
              <Text color="accent" fontSize={12} fontWeight="700">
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
              <Text testID="document-preview" color="text" fontSize={24} fontWeight="700">
                {title.trim() || "Untitled document"}
              </Text>
              <Text testID="document-revision" color="muted" fontSize={13}>
                Revision {saved?.revision ?? 0}
              </Text>
            </YStack>
            <Text color="muted" fontSize={13}>
              Your preview updates as you type. Save to create a new revision.
            </Text>
          </YStack>
        </XStack>
        <ThemeControls />
        <Link href="/appearance">
          <Text color="accent" textDecorationLine="underline">
            Appearance settings
          </Text>
        </Link>
      </YStack>
    </ScrollView>
  );
}
