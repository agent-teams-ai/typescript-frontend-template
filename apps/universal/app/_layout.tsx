import { useState } from "react";
import { Stack } from "expo-router";
import { createDocument } from "@starter/document";
import { createMemoryDocumentStore } from "@starter/document/memory";
import { DocumentSession } from "../src/components/DocumentSession/DocumentSession";
import { ThemeProvider } from "../src/theme/ThemeProvider/ThemeProvider";

export default function RootLayout() {
  // The storage choice of the application. Created per mount, so server requests never share it.
  const [document] = useState(() => createDocument(createMemoryDocumentStore()));
  return (
    <ThemeProvider>
      <DocumentSession document={document}>
        <Stack screenOptions={{ headerShown: false }} />
      </DocumentSession>
    </ThemeProvider>
  );
}
