const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { readFileSync } = require("node:fs");

const mode = process.env.DOCUMENT_WEB_BUILD ?? "off";
if (mode !== "off" && mode !== "web-on") {
  throw new Error("Unsupported DOCUMENT_WEB_BUILD");
}
function assertLiveWebChannel() {
  const identity = JSON.parse(
    readFileSync(path.join(__dirname, "../../product-identity.json"), "utf8"),
  );
  if (identity?.channel !== "development") {
    const error = new Error(
      "Experimental Document live mode requires the development channel until durable recovery is qualified.",
    );
    error.code = "DOCUMENT_LIVE_CHANNEL_DISABLED";
    throw error;
  }
}
const config = getDefaultConfig(__dirname);
const selected = {
  "../composition/createDocumentApi": path.join(
    __dirname,
    "composition/createDocumentApiLive.web.ts",
  ),
  "../composition/DocumentStartupPolicy": path.join(
    __dirname,
    "composition/DocumentStartupPolicyLive.web.ts",
  ),
};
const layout = path.join(__dirname, "app/_layout.tsx");
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    mode === "web-on" &&
    platform === "web" &&
    context.originModulePath === layout &&
    Object.hasOwn(selected, moduleName)
  ) {
    assertLiveWebChannel();
    return context.resolveRequest(context, selected[moduleName], platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
