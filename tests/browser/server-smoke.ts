import { fileURLToPath } from "node:url";
import { createRequestHandler } from "expo-server/adapter/http";
import { runBrowserSmoke } from "./browser-run.ts";
import { checkRenderedPages } from "./rendered-pages.ts";
import { checkRequestThemes } from "./request-themes.ts";
import { serveFiles } from "./web-host.ts";

const build = new URL("../../apps/universal/dist/server/", import.meta.url);
const render = createRequestHandler({ build: fileURLToPath(new URL("server/", build)) });
const host = await serveFiles(new URL("client/", build), {
  documents: () => [],
  next: (req, res) =>
    render(req, res, (error) => {
      if (error !== undefined) {
        throw error;
      }
      res.writeHead(404).end();
    }),
});
await runBrowserSmoke(
  "server-rendered HTML, 404, hydration and isolated visitor themes",
  host,
  async (context) => {
    await checkRenderedPages(context);
    await checkRequestThemes(context);
  },
);
