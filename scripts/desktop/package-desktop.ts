import { fileURLToPath } from "node:url";
import { packager } from "@electron/packager";
import { desktopRoot, readDesktopManifest, resolvePackageOutput } from "./packaged-app.ts";

/** Only the compiled host and its manifest belong to the application archive. */
const archived = /^(?:|\/package\.json|\/dist|\/dist\/(?!.*\.test\.js$)[^/]+\.js)$/u;

const output = await resolvePackageOutput(process.argv[2] ?? "");
const manifest = await readDesktopManifest();
const [application] = await packager({
  dir: desktopRoot,
  out: output,
  overwrite: true,
  asar: true,
  // The host has no runtime dependencies, so there is no module tree to walk.
  prune: false,
  electronVersion: manifest.devDependencies.electron,
  ignore: (path) => !archived.test(path),
  extraResource: [fileURLToPath(new URL("../../apps/universal/dist/single", import.meta.url))],
});
console.log(`Unsigned local application: ${String(application)}`);
