import path from "node:path";
import { createAppWindow, registerAppScheme, serveApp } from "@agent-teams/electron-shell";
import { app, BrowserWindow } from "electron";

registerAppScheme();
// The packager copies the same export next to the application archive.
const root = app.isPackaged
  ? path.join(process.resourcesPath, "single")
  : path.resolve(import.meta.dirname, "../../universal/dist/single");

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
