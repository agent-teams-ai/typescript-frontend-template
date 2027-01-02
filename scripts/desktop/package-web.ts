import { cp, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertDesktopOffGraph } from "./off-graph.ts";

/** Check the private snapshot that is copied into the package, leaving the source untouched. */
export async function stageDesktopWeb(root: string): Promise<string> {
  const parent = await mkdtemp(join(tmpdir(), "desktop-web-package-"));
  const snapshot = join(parent, "snapshot");
  const destination = join(parent, "desktop");
  await cp(root, snapshot, { recursive: true, errorOnExist: true, force: false });
  await assertDesktopOffGraph(snapshot);
  await cp(snapshot, destination, {
    recursive: true,
    errorOnExist: true,
    force: false,
    filter: (path) => !/\.map$/iu.test(path),
  });
  return destination;
}
