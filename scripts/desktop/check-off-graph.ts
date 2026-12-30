import { fileURLToPath } from "node:url";
import { assertDesktopOffGraph } from "./off-graph.ts";

const root = fileURLToPath(new URL("../../apps/universal/dist/desktop/", import.meta.url));
const maps = await assertDesktopOffGraph(root);
process.stdout.write(`Desktop off graph checked in ${maps} source map(s).\n`);
