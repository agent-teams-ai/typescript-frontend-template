import { STANDARD } from "@agent-teams/feature-module-standard";
import { formatNodeReport } from "@agent-teams/feature-module-standard/node";
import { fileURLToPath } from "node:url";
import { checkFeatureProfileModule, readFeatureProfile } from "./feature-profile.ts";
import { checkCommands } from "./check-commands.ts";

const profile = await readFeatureProfile();
if (
  profile.standard.id !== STANDARD.id ||
  profile.standard.version !== STANDARD.version ||
  profile.standard.digest !== STANDARD.digest
) {
  throw new Error("Installed FMS does not match the adopted immutable standard.");
}
const root = fileURLToPath(new URL("..", import.meta.url));
await checkCommands(root);
for (const module of profile.modules) {
  const report = await checkFeatureProfileModule(root, module);
  process.stdout.write(`${module.id}: ${formatNodeReport(report)}\n`);
  if (!report.ok) {
    process.exitCode = 1;
  }
}
