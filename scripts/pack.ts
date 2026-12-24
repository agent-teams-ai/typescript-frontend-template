import { mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { packPackages } from "./artifacts.ts";
import { repositoryRoot } from "./command.ts";

const parent = join(repositoryRoot, ".qualification");
await mkdir(parent, { recursive: true });
const directory = await mkdtemp(join(parent, "packages-"));
const packages = await packPackages(directory);
process.stdout.write(`${JSON.stringify({ directory, packages }, null, 2)}\n`);
