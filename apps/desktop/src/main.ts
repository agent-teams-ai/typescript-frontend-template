import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createAppWindow, registerAppScheme, serveApp } from "@agent-teams/electron-shell";
import { app, BrowserWindow } from "electron";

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
// The packager copies the same export next to the application archive.
const root = app.isPackaged
  ? path.join(process.resourcesPath, "desktop")
  : path.resolve(import.meta.dirname, "../../universal/dist/desktop");

async function start(): Promise<void> {
  await app.whenReady();
  serveApp({ root });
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
