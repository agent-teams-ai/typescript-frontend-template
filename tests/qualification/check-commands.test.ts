import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { checkCommands } from "../../scripts/check-commands.ts";

interface Manifest {
  readonly scripts: Readonly<Record<string, string>>;
}

// A lost or replaced nested check must make this suite red, including app delegation.
await test("complete frontend command path cannot lose a check or delegate to a no-op", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "starter-command-check-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const paths = ["package.json", "apps/universal/package.json", "apps/desktop/package.json"];
  const originals = new Map<string, Manifest>();
  for (const path of paths) {
    const bytes = await readFile(new URL(`../../${path}`, import.meta.url), "utf8");
    const manifest: Manifest = JSON.parse(bytes) as Manifest;
    originals.set(path, manifest);
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), bytes);
  }
  await checkCommands(root);
  const mutate = async (path: string, name: string, command: string | undefined, error: RegExp) => {
    const manifest = originals.get(path);
    assert.ok(manifest);
    const scripts = { ...manifest.scripts, [name]: command };
    await writeFile(join(root, path), JSON.stringify({ ...manifest, scripts }));
    try {
      await assert.rejects(checkCommands(root), error);
    } finally {
      await writeFile(join(root, path), JSON.stringify(manifest));
    }
  };
  const rootManifest = originals.get("package.json");
  assert.ok(rootManifest);
  const check = rootManifest.scripts.check;
  assert.ok(check !== undefined && check.length > 0);
  await mutate(
    "package.json",
    "check",
    check.replace(" && pnpm frontend:check", ""),
    /check must run pnpm frontend:check/u,
  );
  const fast = rootManifest.scripts["check:fast"];
  assert.ok(fast !== undefined && fast.length > 0);
  for (const name of ["typecheck:minimum", "typecheck:declared"]) {
    await mutate("package.json", name, "echo pass", /changed its command/u);
    await mutate(
      "package.json",
      "check:fast",
      fast.replace(` && pnpm ${name}`, ""),
      /check:fast must run pnpm typecheck/u,
    );
  }
  for (const name of [
    "frontend:check",
    "identity:check",
    "tokens:check",
    "test:frontend-model",
    "test:copy:pair",
    "desktop:live",
    "web:desktop:live",
  ]) {
    for (const command of [undefined, "echo pass"]) {
      await mutate("package.json", name, command, /changed its command/u);
    }
  }
  await mutate(
    "package.json",
    "frontend:check",
    "pnpm tokens:check && pnpm test:frontend-model",
    /changed its command/u,
  );
  await mutate(
    "apps/universal/package.json",
    "typecheck",
    "echo pass",
    /apps\/universal\/package.json: typecheck changed/u,
  );
  await mutate(
    "apps/desktop/package.json",
    "build",
    "echo pass",
    /apps\/desktop\/package.json: build changed/u,
  );
  await mutate(
    "apps/desktop/package.json",
    "build:live",
    "echo pass",
    /apps\/desktop\/package.json: build:live changed/u,
  );
  await mutate(
    "apps/universal/package.json",
    "export:desktop:live",
    "echo pass",
    /apps\/universal\/package.json: export:desktop:live changed/u,
  );
  await mutate("package.json", "check", `${check} && false || true`, /only pnpm scripts/u);
  for (const command of ["node scripts/packed-consumers.ts", "stack-toolchain consumer:check"]) {
    await mutate("package.json", "test:packed", command, /test:packed changed its command/u);
  }
  await checkCommands(root);
});
