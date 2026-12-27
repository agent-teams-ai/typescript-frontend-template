import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addInstalledProfiles } from "../../scripts/growth-consumer.ts";

await test("growth persists both installed profiles without losing the existing native configuration", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "growth-profile-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const original = {
    schemaVersion: 1,
    profile: "typescript-node",
    typecheck: { projects: ["tsconfig.json"] },
    lint: { config: ".oxlintrc.json", paths: ["src"] },
    format: { paths: ["src"] },
    consumers: {
      packageRoots: ["packages"],
      profiles: [
        {
          id: "contracts",
          packages: ["@grown/document-contracts"],
          entry: "tests/consumers/contracts.ts",
          portable: true,
        },
        {
          id: "plain",
          packages: ["@grown/document-contracts", "@grown/document"],
          entry: "tests/consumers/plain.ts",
          portable: true,
        },
      ],
    },
  };
  const path = join(root, "toolchain.config.json");
  await writeFile(path, JSON.stringify(original));
  await addInstalledProfiles(root, "@grown/");
  const actual: unknown = JSON.parse(await readFile(path, "utf8"));
  assert.deepEqual(actual, {
    ...original,
    consumers: {
      ...original.consumers,
      profiles: [
        ...original.consumers.profiles,
        {
          id: "csv-format",
          packages: ["@grown/csv-format"],
          entry: "tests/csv-format/consumer.ts",
          portable: true,
        },
        {
          id: "document-export",
          packages: [
            "@grown/document-contracts",
            "@grown/document",
            "@grown/csv-format",
            "@grown/document-export",
          ],
          entry: "tests/document-export/consumer.ts",
          portable: true,
        },
      ],
    },
  });
});
