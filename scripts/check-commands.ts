import assert from "node:assert/strict";
import { join } from "node:path";
import { readObject } from "./artifacts.ts";

/** The checks behind the architecture rules. Changing one of them needs a reviewed edit here. */
const enforced: Readonly<Record<string, string>> = {
  "foundation:check": "agent-teams-foundation check",
  test: "node --test tests/**/*.test.ts",
  "test:packed": "node scripts/packed-consumers.ts",
  "test:boundaries": "node scripts/boundary-consumer.ts",
  "test:rename": "node scripts/renamed-consumer.ts",
};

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
  const { scripts } = await readObject(join(root, "package.json"));
  assert.ok(typeof scripts === "object" && scripts !== null, "Missing package scripts.");
  const fast = chain(scripts, "check:fast");
  const complete = chain(scripts, "check");
  const architecture = "architecture:check";
  for (const [name, command] of Object.entries({
    ...enforced,
    [architecture]: "node scripts/check-features.ts",
  })) {
    assert.equal(Reflect.get(scripts, name), command, `${name} changed its command.`);
  }
  assert.ok(fast.includes(`pnpm ${architecture}`), `check:fast must run pnpm ${architecture}.`);
  for (const name of ["check:fast", ...Object.keys(enforced)]) {
    assert.ok(complete.includes(`pnpm ${name}`), `check must run pnpm ${name}.`);
  }
}
