import assert from "node:assert/strict";
import { lstat, readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  canonicalDocsScripts,
  canonicalManagedRoute,
  checkConsumerIntegration,
  type ConsumerIntegrationExecutionV1,
  type ManagedSuccessorProfile,
} from "@agent-teams/docs-protocol-agent-teams";
import { repositoryRoot, runNode } from "./command.ts";

const integrationPath = "architecture/foundation/docs-consumer-integration.json";
const controllerVersion = "26.12.1";
const entrypoint = fileURLToPath(import.meta.url);

function requireCurrentCheck(result: ConsumerIntegrationExecutionV1): void {
  assert.ok(
    result.command === "consumer.check" &&
      result.outcome === "current" &&
      result.issues.length === 0 &&
      result.plan?.outcome === "current" &&
      result.plan.assets.length === 5 &&
      result.plan.assets.every(
        (asset) => asset.state === "exact-current" && asset.action === "none",
      ),
    `Managed Docs source native check refused: ${JSON.stringify(result)}`,
  );
}

async function checkNativeSource(): Promise<ConsumerIntegrationExecutionV1> {
  assert.equal(
    process.versions.node,
    controllerVersion,
    "Managed Docs source requires the qualified Node 26.12.1 controller.",
  );
  const result = await checkConsumerIntegration({ consumerRoot: repositoryRoot });
  process.stdout.write(
    `${JSON.stringify({ role: "managed-source-controller", node: process.versions.node, result })}\n`,
  );
  requireCurrentCheck(result);
  return result;
}

/** Native ownership validates the source; only exact selected assets leave the copy. */
export async function inspectManagedCopySource() {
  const stat = await lstat(join(repositoryRoot, integrationPath)).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return;
    }
    throw error;
  });
  if (stat === undefined) {
    return;
  }
  const refusal =
    "Managed Docs source requires a valid schema-4 native integration profile before rename.";
  assert.ok(stat.isFile(), refusal);
  let input: unknown;
  try {
    input = JSON.parse(await readFile(join(repositoryRoot, integrationPath), "utf8"));
  } catch {
    throw new Error(refusal);
  }
  assert.ok(
    input !== null &&
      typeof input === "object" &&
      "schemaVersion" in input &&
      input.schemaVersion === 4,
    refusal,
  );
  // Shape and managed state belong to the public native owner, not this adapter.
  const controller =
    process.versions.node === controllerVersion
      ? process.execPath
      : process.env.TEMPLATE_DOCS_NODE26_EXECUTABLE;
  assert.ok(
    controller !== undefined && isAbsolute(controller),
    "Set TEMPLATE_DOCS_NODE26_EXECUTABLE to the absolute qualified Node 26.12.1 binary.",
  );
  if (controller === process.execPath) {
    await checkNativeSource();
  } else {
    const checked = await runNode([entrypoint], repositoryRoot, [0], controller);
    const envelope = JSON.parse(checked.stdout) as {
      role: string;
      node: string;
      result: ConsumerIntegrationExecutionV1;
    };
    assert.equal(envelope.role, "managed-source-controller");
    assert.equal(envelope.node, controllerVersion);
    requireCurrentCheck(envelope.result);
    process.stdout.write(checked.stdout);
  }
  const profile = input as ManagedSuccessorProfile;
  assert.deepEqual(
    await readFile(join(repositoryRoot, profile.profilePath)),
    await readFile(join(repositoryRoot, "docs.config.yaml")),
    "Managed copy requires the reviewed portable documentation policy without custom changes.",
  );
  const agents = await readFile(join(repositoryRoot, "AGENTS.md"), "utf8");
  const route = `<!-- agent-teams:portable-docs:start -->\n${canonicalManagedRoute(profile.skillPath)}\n<!-- agent-teams:portable-docs:end -->`;
  assert.equal(
    agents.split(route).length,
    2,
    "Managed copy requires the exact observed route wrapper.",
  );
  const manifest = JSON.parse(await readFile(join(repositoryRoot, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };
  assert.equal(
    manifest.scripts["docs:context"],
    `agent-teams-docs context --consumer . --profile ${profile.profilePath}`,
    "Managed copy refuses an unreviewed documentation context command.",
  );
  Object.assign(manifest.scripts, canonicalDocsScripts("docs.config.yaml"));
  manifest.scripts["docs:context"] =
    "agent-teams-docs context --consumer . --profile docs.config.yaml";
  return {
    controller,
    profilePath: profile.profilePath,
    skillPath: profile.skillPath,
    omittedPaths: [
      integrationPath,
      profile.profilePath,
      profile.skillPath,
      profile.callerWorkflowPath,
      profile.managedStatePath,
      profile.qualification.contractPath,
    ],
    agentsBytes: agents.replace(route, ""),
    manifestBytes: `${JSON.stringify(manifest, null, 2)}\n`,
  };
}

if (process.argv[1] === entrypoint) {
  await checkNativeSource();
}
