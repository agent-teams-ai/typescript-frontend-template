import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { repositoryRoot } from "../../scripts/command.ts";
import { prepareConsumerIdentity } from "../../scripts/copy-consumer.ts";

function object(value: unknown): Record<string, unknown> {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value));
  return Object.fromEntries(Object.entries(value));
}
function nameOf(json: string): string {
  const name = object(JSON.parse(json) as unknown).name;
  assert.equal(typeof name, "string");
  return String(name);
}

const identityPath = "packages/document-gm-contracts/src/features/document/contracts/identity.ts";

await test("fresh copies get distinct stable Document and journal identities", async () => {
  const original = await readFile(join(repositoryRoot, identityPath), "utf8");
  const first = await prepareConsumerIdentity(repositoryRoot, "example", "@alpha/", () => true);
  const same = await prepareConsumerIdentity(repositoryRoot, "example", "@alpha/", () => true);
  const otherScope = await prepareConsumerIdentity(repositoryRoot, "example", "@beta/", () => true);
  const otherProject = await prepareConsumerIdentity(
    repositoryRoot,
    "other",
    "@alpha/",
    () => true,
  );
  const noted = `${original}\n// Local note.\n`;
  const firstCopy = first(noted, identityPath);
  assert.equal(firstCopy, same(noted, identityPath));
  assert.notEqual(firstCopy, otherScope(noted, identityPath));
  assert.notEqual(firstCopy, otherProject(noted, identityPath));
  assert.match(firstCopy, /namespace: "p-[0-9a-f]{24}"/u);
  assert.match(firstCopy, /journalId: "p-[0-9a-f]{24}"/u);
  assert.ok(firstCopy.endsWith("\n// Local note.\n"));
  assert.throws(
    () => first(original.replace("journalId:", "changedJournal:"), identityPath),
    /valid managed block/u,
  );
  assert.equal(await readFile(join(repositoryRoot, identityPath), "utf8"), original);
  await assert.rejects(
    prepareConsumerIdentity(repositoryRoot, "example", "@alpha/", (path) => path !== identityPath),
    /Selected copy must include the Document identity/u,
  );
});

await test("same-scope projects get distinct package names without stacking prefixes", async () => {
  const temporary = await mkdtemp(join(tmpdir(), "starter-copy-prefix-"));
  const source = join(temporary, "source");
  const firstCopy = join(temporary, "first");
  const identity = `export const documentIdentity = {
  namespace: "starter",
  productNamespace: "product",
  packagePrefix: "",
  ownerAuthority: "starter",
  ownerPath: [],
  journalId: null,
} as const;\n`;
  const files: Readonly<Record<string, string>> = {
    "package.json": '{"name":"@source/original","devDependencies":{"@other/shared-ui":"1.0.0"}}',
    "packages/document/package.json": '{"name":"@source/document"}',
    "packages/document-contracts/package.json": '{"name":"@source/document-contracts"}',
    "packages/document-gm/package.json": '{"name":"@source/document-gm"}',
    "packages/document-gm-contracts/package.json": '{"name":"@source/document-gm-contracts"}',
    [identityPath]: identity,
  };
  try {
    for (const [path, content] of Object.entries(files)) {
      await mkdir(dirname(join(source, path)), { recursive: true });
      await writeFile(join(source, path), content);
    }
    const alpha = await prepareConsumerIdentity(source, "alpha", "@team/", () => true);
    const beta = await prepareConsumerIdentity(source, "beta", "@team/", () => true);
    const documentManifest = files["packages/document/package.json"];
    const rootManifest = files["package.json"];
    assert.ok(documentManifest !== undefined && rootManifest !== undefined);
    const firstManifest = alpha(documentManifest, "packages/document/package.json");
    const firstName = nameOf(firstManifest);
    const secondName = nameOf(beta(documentManifest, "packages/document/package.json"));
    assert.notEqual(firstName, secondName);
    assert.match(firstName, /^@team\/alpha-p-[0-9a-f]{24}-document$/u);
    assert.match(secondName, /^@team\/beta-p-[0-9a-f]{24}-document$/u);
    const copiedRoot = object(JSON.parse(alpha(rootManifest, "package.json")) as unknown);
    assert.equal(object(copiedRoot.devDependencies)["@other/shared-ui"], "1.0.0");
    const collisionManifest = object(JSON.parse(rootManifest) as unknown);
    collisionManifest.devDependencies = {
      ...object(collisionManifest.devDependencies),
      "@team/shared-ui": "1.0.0",
    };
    await writeFile(join(source, "package.json"), JSON.stringify(collisionManifest));
    await assert.rejects(
      prepareConsumerIdentity(source, "alpha", "@team/", () => true),
      /npm scope is already used by an external dependency/u,
    );
    await writeFile(join(source, "package.json"), rootManifest);
    for (const [path, content] of Object.entries(files)) {
      await mkdir(dirname(join(firstCopy, path)), { recursive: true });
      await writeFile(join(firstCopy, path), alpha(content, path));
    }
    const gamma = await prepareConsumerIdentity(firstCopy, "gamma", "@team/", () => true);
    const thirdName = nameOf(gamma(firstManifest, "packages/document/package.json"));
    assert.match(thirdName, /^@team\/gamma-p-[0-9a-f]{24}-document$/u);
    assert.ok(!thirdName.includes("alpha-p-"));
    await writeFile(join(firstCopy, identityPath), beta(identity, identityPath));
    await assert.rejects(
      prepareConsumerIdentity(firstCopy, "gamma", "@team/", () => true),
      /package name disagrees with the retained identity/u,
    );
    const changed = identity.replace(
      'productNamespace: "product"',
      'productNamespace: "different"',
    );
    assert.throws(() => alpha(changed, identityPath), /metadata is inconsistent/u);
    const longPackage = join(source, "packages/long/package.json");
    await mkdir(dirname(longPackage), { recursive: true });
    await writeFile(longPackage, JSON.stringify({ name: `@source/${"x".repeat(109)}` }));
    const maxScope = `@${"s".repeat(63)}/`;
    const maxProject = `a${"p".repeat(62)}`;
    const max = await prepareConsumerIdentity(source, maxProject, maxScope, () => true);
    const validName = nameOf(
      max(await readFile(longPackage, "utf8"), "packages/long/package.json"),
    );
    assert.equal(Buffer.byteLength(validName, "utf8"), 214);
    await writeFile(longPackage, JSON.stringify({ name: `@source/${"x".repeat(110)}` }));
    await assert.rejects(
      prepareConsumerIdentity(source, maxProject, maxScope, () => true),
      /package name is invalid or too long/u,
    );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
