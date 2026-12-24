import { readFile, realpath, stat } from "node:fs/promises";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import path from "node:path";

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".map": "application/json",
};

export interface FileHost {
  /** Files that may answer an extensionless page request, in order. */
  readonly documents: (pathname: string) => readonly string[];
  /** Page body for an unknown route. The status stays 404. */
  readonly notFound?: string;
  /** Receives requests that no file answers. */
  readonly next?: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
}

/** Serves one export directory exactly as its hosting profile allows, without hidden fallbacks. */
export async function serveFiles(directory: URL, host: FileHost): Promise<RequestListener> {
  const root = await realpath(directory);

  async function find(relativePath: string): Promise<string | undefined> {
    try {
      const file = await realpath(path.resolve(root, relativePath));
      return file.startsWith(root + path.sep) && (await stat(file)).isFile() ? file : undefined;
    } catch (error) {
      if (["ENOENT", "ENOTDIR"].includes(String((error as NodeJS.ErrnoException).code))) {
        return undefined;
      }
      throw error;
    }
  }

  async function send(res: ServerResponse, file: string, status = 200): Promise<void> {
    const body = await readFile(file);
    res.writeHead(status, {
      "content-type": mime[path.extname(file)] ?? "application/octet-stream",
      "content-length": body.length,
      "x-content-type-options": "nosniff",
    });
    res.end(body);
  }

  async function respond(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== "GET") {
      res.writeHead(405).end();
      return;
    }
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    if (pathname.includes("\0") || pathname.includes("\\") || pathname.split("/").includes("..")) {
      res.writeHead(400).end();
      return;
    }
    const page =
      (req.headers.accept?.includes("text/html") ?? false) && path.posix.extname(pathname) === "";
    const candidates = page ? host.documents(pathname) : [`.${pathname}`];
    for (const candidate of candidates) {
      const file = await find(candidate);
      if (file !== undefined) {
        await send(res, file);
        return;
      }
    }
    if (host.next !== undefined) {
      await host.next(req, res);
      return;
    }
    const missing = page && host.notFound !== undefined ? await find(host.notFound) : undefined;
    if (missing === undefined) {
      res.writeHead(404).end();
    } else {
      await send(res, missing, 404);
    }
  }

  return (req, res) => {
    respond(req, res).catch((error: unknown) => {
      console.error("Host failure:", error);
      if (!res.headersSent) {
        res.writeHead(error instanceof URIError ? 400 : 500);
      }
      res.end();
    });
  };
}
