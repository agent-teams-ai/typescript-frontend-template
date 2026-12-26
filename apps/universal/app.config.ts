/// <reference types="node" />

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ExpoConfig } from "expo/config";
import {
  assertReleaseIdentity,
  parseProductIdentity,
} from "../../scripts/desktop/product-identity.ts";

const identity = parseProductIdentity(
  JSON.parse(readFileSync(join(__dirname, "../../product-identity.json"), "utf8")),
);
if (identity.channel !== "development") {
  assertReleaseIdentity(identity);
}

const requestedOutput: unknown = process.env.EXPO_WEB_OUTPUT;
const output = requestedOutput ?? "single";
if (output !== "single" && output !== "static" && output !== "server") {
  throw new Error("Unsupported EXPO_WEB_OUTPUT");
}

/** Server HTML contains the visitor's theme, so a shared cache must never reuse it. */
const personalPage = { "Cache-Control": "private, no-store" };
const nativeSuffix = identity.channel === "stable" ? "" : `.${identity.channel}`;
const sampleNativeId = `org.example.${identity.id.replaceAll("-", "_")}`;
const release = identity.channel !== "development";

const config: ExpoConfig = {
  name: identity.name,
  slug: identity.id,
  scheme: release
    ? `${identity.release.urlScheme}${nativeSuffix.replace(".", "-")}`
    : `${identity.id}-development`,
  ios: {
    bundleIdentifier: `${release ? identity.release.iosBundleIdentifier : sampleNativeId.replaceAll("_", "-")}${nativeSuffix}`,
  },
  android: {
    package: `${release ? identity.release.androidPackage : sampleNativeId}${nativeSuffix}`,
  },
  // Lets the System appearance follow the device. The default keeps native applications light.
  userInterfaceStyle: "automatic",
  plugins: [["expo-router", output === "server" ? { headers: personalPage } : {}]],
  web: { bundler: "metro", output },
  experiments: { typedRoutes: true },
};

export default config;
