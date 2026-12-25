import { fileURLToPath } from "node:url";
import { packager } from "@electron/packager";
import { desktopRoot, readDesktopManifest, resolvePackageOutput } from "./packaged-app.ts";

const output = await resolvePackageOutput(process.argv[2] ?? "");
const manifest = await readDesktopManifest();
/**
 * Only the manifest, the compiled host and its direct dependencies belong to the archive. A package
 * with dependencies of its own needs a bundled host, because pnpm keeps those outside this tree.
 */
const archived = ["package.json", "dist"].concat(
  Object.keys(manifest.dependencies).map((name) => `node_modules/${name}`),
);
const belongs = (path: string) =>
  archived.some(
    (entry) => `${path}/`.startsWith(`/${entry}/`) || `/${entry}/`.startsWith(`${path}/`),
  );

const [application] = await packager({
  dir: desktopRoot,
  out: output,
  overwrite: true,
  asar: true,
  // The list above already selects the runtime dependencies.
  prune: false,
  electronVersion: manifest.devDependencies.electron,
  ignore: (path) => !belongs(path),
  extraResource: [fileURLToPath(new URL("../../apps/universal/dist/single", import.meta.url))],
});
console.log(`Unsigned local application: ${String(application)}`);
