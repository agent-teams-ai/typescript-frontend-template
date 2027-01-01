import assert from "node:assert/strict";
import { join } from "node:path";
import { readFile } from "node:fs/promises";

/** The checks behind the architecture rules. Changing one of them needs a reviewed edit here. */
const enforced: Readonly<Record<string, string>> = {
  "foundation:check": "agent-teams-foundation check",
  test: "node --test tests/**/*.test.ts",
  "test:packed": "stack-toolchain consumer:check && node scripts/packed-consumers.ts",
  "test:boundaries": "node scripts/boundary-consumer.ts",
  "test:rename": "node scripts/renamed-consumer.ts",
};

/** Consumer-owned frontend invocations, including the app commands they delegate to. */
const frontend = [
  {
    manifest: "package.json",
    name: "frontend:check",
    command:
      "pnpm identity:check && pnpm tokens:check && pnpm --dir apps/universal typecheck && pnpm --dir apps/desktop build && pnpm test:frontend-model",
  },
  {
    manifest: "package.json",
    name: "identity:check",
    command: "node scripts/desktop/build-identity.ts --check",
  },
  {
    manifest: "package.json",
    name: "tokens:check",
    command: "node scripts/tokens/generate-themes.ts --check",
  },
  {
    manifest: "package.json",
    name: "test:frontend-model",
    command: "node --test apps/universal/tests/*.test.ts",
  },
  {
    manifest: "package.json",
    name: "test:copy:pair",
    command: "node scripts/copy-pair-consumer.ts",
  },
  {
    manifest: "package.json",
    name: "test:lmu:browser",
    command: "node tests/browser/lmu-smoke.ts",
  },
  { manifest: "apps/universal/package.json", name: "typecheck", command: "tsc --noEmit" },
  {
    manifest: "apps/universal/package.json",
    name: "export:desktop:live",
    command:
      "cross-env DOCUMENT_WEB_BUILD=desktop-dev-on EXPO_WEB_OUTPUT=single expo export --platform web --output-dir dist/desktop-live-dev --source-maps --max-workers 2",
  },
  {
    manifest: "apps/desktop/package.json",
    name: "build",
    command: "node ../../scripts/desktop/build-identity.ts --desktop && tsc",
  },
  {
    manifest: "apps/desktop/package.json",
    name: "build:live",
    command: "node ../../scripts/desktop/build-identity.ts --desktop-live && tsc",
  },
  {
    manifest: "package.json",
    name: "desktop:live",
    command:
      "pnpm web:desktop:live && pnpm --dir apps/desktop build:live && pnpm --dir apps/desktop start",
  },
  {
    manifest: "package.json",
    name: "web:desktop:live",
    command: "pnpm identity:check && pnpm build && pnpm --dir apps/universal export:desktop:live",
  },
] as const;

async function scriptsAt(root: string, path: string): Promise<object> {
  const manifest: unknown = JSON.parse(await readFile(join(root, path), "utf8"));
  assert.ok(typeof manifest === "object" && manifest !== null, `Missing manifest: ${path}.`);
  const scripts: unknown = Reflect.get(manifest, "scripts");
  assert.ok(typeof scripts === "object" && scripts !== null, `Missing package scripts: ${path}.`);
  return scripts;
}

function chain(scripts: object, name: string): readonly string[] {
  const script: unknown = Reflect.get(scripts, name);
  assert.ok(typeof script === "string", `Missing script: ${name}`);
  const commands = script.split(" && ");
  assert.ok(
    commands.every((command) => /^pnpm [a-z0-9][a-z0-9:-]*$/u.test(command)),
    `${name} may chain only pnpm scripts with &&.`,
  );
  return commands;
}

/** Refuses a full check that silently lost or replaced one of its parts. */
export async function checkCommands(root: string): Promise<void> {
  const scripts = await scriptsAt(root, "package.json");
  for (const entry of frontend) {
    const commands =
      entry.manifest === "package.json" ? scripts : await scriptsAt(root, entry.manifest);
    assert.equal(
      Reflect.get(commands, entry.name),
      entry.command,
      `${entry.manifest}: ${entry.name} changed its command.`,
    );
  }
  const fast = chain(scripts, "check:fast");
  const complete = chain(scripts, "check");
  const architecture = "architecture:check";
  for (const [name, command] of Object.entries({
    ...enforced,
    [architecture]: "node scripts/check-features.ts && node scripts/check-consumer-standard.ts",
  })) {
    assert.equal(Reflect.get(scripts, name), command, `${name} changed its command.`);
  }
  assert.ok(fast.includes(`pnpm ${architecture}`), `check:fast must run pnpm ${architecture}.`);
  assert.equal(
    Reflect.get(scripts, "typecheck:minimum"),
    "stack-toolchain compile --project tests/composition/tsconfig.minimum.json",
    "typecheck:minimum changed its command.",
  );
  assert.ok(fast.includes("pnpm typecheck:minimum"), "check:fast must run pnpm typecheck:minimum.");
  assert.equal(
    Reflect.get(scripts, "typecheck:declared"),
    "node node_modules/typescript/bin/tsc --project tests/composition/tsconfig.minimum.json --pretty false",
    "typecheck:declared changed its command.",
  );
  assert.ok(
    fast.includes("pnpm typecheck:declared"),
    "check:fast must run pnpm typecheck:declared.",
  );
  for (const name of ["check:fast", "frontend:check", ...Object.keys(enforced)]) {
    assert.ok(complete.includes(`pnpm ${name}`), `check must run pnpm ${name}.`);
  }
}
