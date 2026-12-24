import { Stack } from "expo-router";
import { DocumentSession } from "../src/components/DocumentSession/DocumentSession";
import { ThemeProvider } from "../src/theme/ThemeProvider/ThemeProvider";

export default function RootLayout() {
  return (
    <ThemeProvider>
      <DocumentSession>
        <Stack screenOptions={{ headerShown: false }} />
      </DocumentSession>
    </ThemeProvider>
  );
}
