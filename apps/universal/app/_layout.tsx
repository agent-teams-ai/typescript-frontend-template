import { useState } from "react";
import { Stack } from "expo-router";
import { createDocumentApi } from "../composition/createDocumentApi";
import { DocumentSession } from "../src/components/DocumentSession/DocumentSession";
import { ThemeProvider } from "../src/theme/ThemeProvider/ThemeProvider";

export default function RootLayout() {
  // Created per mount, so server requests never share a store.
  const [document] = useState(createDocumentApi);
  return (
    <ThemeProvider>
      <DocumentSession document={document}>
        <Stack screenOptions={{ headerShown: false }} />
      </DocumentSession>
    </ThemeProvider>
  );
}
