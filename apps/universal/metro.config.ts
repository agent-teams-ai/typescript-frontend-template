import { readFileSync } from "node:fs";
import path from "node:path";
import { getDefaultConfig } from "expo/metro-config";
import { selectDocumentMetroModule } from "./metro-selector.ts";

const root = import.meta.dirname;
const mode = process.env.DOCUMENT_WEB_BUILD ?? "off";
if (mode !== "off" && mode !== "web-on" && mode !== "desktop-dev-on") {
  throw new Error("Unsupported DOCUMENT_WEB_BUILD");
}
const config = getDefaultConfig(root);
const selected = {
  "../composition/createDocumentApi": path.join(root, "composition/createDocumentApiLive.web.ts"),
  "../composition/DocumentStartupPolicy": path.join(
    root,
    "composition/DocumentStartupPolicyLive.web.ts",
  ),
};
const desktopSelected = {
  ...selected,
  "../composition/createDocumentApi": path.join(
    root,
    "composition/createDocumentApiDesktopLive.web.ts",
  ),
};
const layout = path.join(root, "app/_layout.tsx");
const resolveRequest: NonNullable<typeof config.resolver.resolveRequest> = (
  context,
  moduleName,
  platform,
) => {
  const target = selectDocumentMetroModule({
    mode,
    platform,
    origin: context.originModulePath,
    moduleName,
    layout,
    selected,
    desktopSelected,
    readChannel: () => {
      const identity: unknown = JSON.parse(
        readFileSync(path.join(root, "../../product-identity.json"), "utf8"),
      );
      return typeof identity === "object" && identity !== null && "channel" in identity
        ? identity.channel
        : undefined;
    },
  });
  return context.resolveRequest(context, target, platform);
};
export default { ...config, resolver: { ...config.resolver, resolveRequest } };
