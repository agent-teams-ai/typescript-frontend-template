import { runBrowserSmoke } from "./browser-run.ts";
import { checkRenderedPages } from "./rendered-pages.ts";
import { serveFiles } from "./web-host.ts";

const files = await serveFiles(new URL("../../apps/universal/dist/static/", import.meta.url), {
  documents: (pathname) => (pathname === "/" ? ["index.html"] : [`.${pathname}.html`]),
  notFound: "+not-found.html",
});
await runBrowserSmoke("static HTML per route, 404 and hydration", files, checkRenderedPages);
