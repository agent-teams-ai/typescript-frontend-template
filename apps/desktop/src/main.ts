import { app, BrowserWindow, protocol } from "electron";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { contentSecurityPolicy } from "./policy";
import { isLocalUrl, resolveRoute } from "./routes";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
// The packager copies the same export next to the application archive.
const root = app.isPackaged
  ? path.join(process.resourcesPath, "single")
  : path.resolve(__dirname, "../../universal/dist/single");
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

async function readAsset(relativePath: string): Promise<Buffer> {
  const realRoot = await realpath(root);
  const target = await realpath(path.resolve(realRoot, relativePath));
  if (!target.startsWith(realRoot + path.sep)) {
    throw new Error("Outside asset root");
  }
  return readFile(target);
}

async function handle(request: Request): Promise<Response> {
  if (request.method !== "GET") {
    return new Response(null, { status: 405 });
  }
  // Electron leaves request.destination empty here, but page navigations still accept HTML.
  const page = request.headers.get("accept")?.includes("text/html") ?? false;
  const route = resolveRoute(request.url, page);
  if (route.kind === "reject") {
    return new Response(null, { status: 400 });
  }
  let name = route.relativePath;
  let data: Buffer;
  try {
    data = await readAsset(name);
  } catch (error) {
    if (!route.fallback || (error as NodeJS.ErrnoException).code !== "ENOENT") {
      return new Response(null, { status: 404 });
    }
    name = "index.html";
    try {
      data = await readAsset(name);
    } catch {
      return new Response(null, { status: 404 });
    }
  }
  const extension = path.extname(name).toLowerCase();
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": types[extension] ?? "application/octet-stream",
      "Content-Security-Policy": contentSecurityPolicy(
        extension === ".html" ? data.toString("utf8") : undefined,
      ),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function createWindow(): Promise<void> {
  const window = new BrowserWindow({
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (!isLocalUrl(url)) {
      event.preventDefault();
    }
  });
  window.webContents.on("will-redirect", (event, url) => {
    if (!isLocalUrl(url)) {
      event.preventDefault();
    }
  });
  try {
    await window.loadURL("app://local/");
  } catch (error) {
    window.destroy();
    throw error;
  }
}

async function start(): Promise<void> {
  await app.whenReady();
  protocol.handle("app", handle);
  await createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow().catch(reportFatal);
    }
  });
}

function reportFatal(error: unknown): void {
  console.error("Desktop startup failed", error);
  app.exit(1);
}

void start().catch(reportFatal);
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
