import type { ExpoConfig } from "expo/config";

const requestedOutput: unknown = process.env.EXPO_WEB_OUTPUT;
const output = requestedOutput ?? "single";
if (output !== "single" && output !== "static" && output !== "server") {
  throw new Error("Unsupported EXPO_WEB_OUTPUT");
}

const config: ExpoConfig = {
  name: "Document Studio",
  slug: "typescript-frontend-template",
  scheme: "typescript-frontend-template",
  plugins: ["expo-router"],
  web: { bundler: "metro", output },
  experiments: { typedRoutes: true },
};

export default config;
