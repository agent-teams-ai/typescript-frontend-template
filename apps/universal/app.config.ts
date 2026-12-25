import type { ExpoConfig } from "expo/config";

const requestedOutput: unknown = process.env.EXPO_WEB_OUTPUT;
const output = requestedOutput ?? "single";
if (output !== "single" && output !== "static" && output !== "server") {
  throw new Error("Unsupported EXPO_WEB_OUTPUT");
}

/** Server HTML contains the visitor's theme, so a shared cache must never reuse it. */
const personalPage = { "Cache-Control": "private, no-store" };

const config: ExpoConfig = {
  name: "Document Studio",
  slug: "typescript-frontend-template",
  scheme: "typescript-frontend-template",
  // Lets the System appearance follow the device. The default keeps native applications light.
  userInterfaceStyle: "automatic",
  plugins: [["expo-router", output === "server" ? { headers: personalPage } : {}]],
  web: { bundler: "metro", output },
  experiments: { typedRoutes: true },
};

export default config;
