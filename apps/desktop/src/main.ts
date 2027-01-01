import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createAppWindow, registerAppScheme, serveApp } from "@agent-teams/electron-shell";
import { app, BrowserWindow } from "electron";
import { openDesktopLiveSnapshot, validateDesktopProfile } from "./profile.js";

// The build copies the reviewed product authority alongside this host. Configure both paths
// before ready/session creation; a rebrand never migrates an ambiguous legacy profile.
const identity = JSON.parse(
  readFileSync(new URL("./product-identity.json", import.meta.url), "utf8"),
) as { readonly id: string; readonly channel: string; readonly name: string };
if (
  !/^[a-z][a-z0-9-]{0,62}$/u.test(identity.id) ||
  !["development", "preview", "stable"].includes(identity.channel)
) {
  throw new Error("PRODUCT_IDENTITY_INVALID");
}
const requested: unknown = JSON.parse(
  readFileSync(new URL("./desktop-profile.json", import.meta.url), "utf8"),
);
const live =
  typeof requested === "object" &&
  requested !== null &&
  "kind" in requested &&
  requested.kind === "desktop-dev-on";
const snapshot = live
  ? openDesktopLiveSnapshot(requested, {
      packaged: app.isPackaged,
      owner: identity,
      sourceRoot: path.resolve(import.meta.dirname, "../../universal/dist/desktop-live-dev"),
    })
  : undefined;
const root =
  snapshot?.root ??
  (app.isPackaged
    ? path.join(process.resourcesPath, "desktop")
    : path.resolve(import.meta.dirname, "../../universal/dist/desktop"));
const buildProfile =
  snapshot?.profile ??
  validateDesktopProfile(requested, {
    packaged: app.isPackaged,
    owner: identity,
  });
if (snapshot !== undefined) {
  process.once("exit", () => {
    snapshot.close();
  });
}
const profile = path.join(
  app.getPath("appData"),
  "frontend-products",
  identity.id,
  identity.channel,
);
const sessions = path.join(profile, "sessions");
mkdirSync(sessions, { recursive: true });
app.setName(identity.name);
app.setPath("userData", profile);
app.setPath("sessionData", sessions);

registerAppScheme();
async function start(): Promise<void> {
  await app.whenReady();
  serveApp(
    buildProfile.kind === "desktop-dev-on"
      ? { root, permissions: ["persistent-storage"] }
      : { root },
  );
  await createAppWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createAppWindow().catch(reportFatal);
    }
  });
}

function reportFatal(error: unknown): void {
  console.error("Desktop startup failed", error);
  app.exit(1);
}

start().catch(reportFatal);
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
