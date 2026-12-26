import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runNode } from "../../scripts/command.ts";
import { inputDefault } from "../support/theme-inputs.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));

await test("real generator supports one, two and three independent brand identities and adversarial accents", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "frontend-theme-generation-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "scripts/tokens"), { recursive: true });
  await mkdir(join(root, "apps/universal/src/theme"), { recursive: true });
  await mkdir(join(root, "tokens"));
  await writeFile(join(root, "package.json"), '{"type":"module"}\n');
  await symlink(join(repository, "node_modules"), join(root, "node_modules"), "dir");
  await copyFile(
    join(repository, "scripts/tokens/generate-themes.ts"),
    join(root, "scripts/tokens/generate-themes.ts"),
  );
  await writeFile(
    join(root, "verify.ts"),
    String.raw`
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brands, defaultBrand, themes } from "./apps/universal/src/theme/tokens.ts";
const manifest = JSON.parse(readFileSync(new URL("./tokens/brands.json", import.meta.url), "utf8"));
assert.deepEqual(Object.keys(brands), manifest.map(({ id }) => id));
assert.equal(defaultBrand, manifest[0].id);
for (const { id, label, Light, Dark } of manifest) {
  assert.deepEqual(brands[id], { label, Light, Dark }, "generated mapping matches raw manifest");
}
for (const name of ["dayPalette", "nightPalette"]) {
  const palette = JSON.parse(readFileSync(new URL("./tokens/" + name + ".json", import.meta.url), "utf8"));
  for (const [role, token] of Object.entries(palette)) {
    const hex = "#" + token.$value.components.map((channel) => Math.round(channel * 255).toString(16).padStart(2, "0")).join("");
    assert.equal(themes[name][role], hex, name + "." + role);
  }
}
`,
  );
  for (const [name, source] of [
    ["dayPalette", inputDefault.Light],
    ["nightPalette", inputDefault.Dark],
  ] as const) {
    const palette = JSON.parse(
      await readFile(join(repository, `tokens/${source}.json`), "utf8"),
    ) as Record<string, { $type: string; $value: { colorSpace: string; components: number[] } }>;
    assert.ok(palette.surface && palette.text);
    // This palette passes the shared contract. Accent must therefore never be used as surface text.
    palette.accent = structuredClone(palette.surface);
    palette.onAccent = structuredClone(palette.text);
    await writeFile(join(root, `tokens/${name}.json`), JSON.stringify(palette));
  }
  const samples = [
    {
      id: "cedar",
      label: "Cedar UI",
      Light: "dayPalette",
      Dark: "nightPalette",
    },
    {
      id: "rtlSpace",
      label: "مساحة الأفكار",
      Light: "nightPalette",
      Dark: "dayPalette",
    },
    {
      id: "thirdPlace",
      label: "Ein besonders langer übersetzter Markenname",
      Light: "dayPalette",
      Dark: "nightPalette",
    },
  ];
  for (const count of [1, 2, 3]) {
    const manifest = samples.slice(0, count).toReversed();
    await writeFile(join(root, "tokens/brands.json"), JSON.stringify(manifest));
    await runNode(["scripts/tokens/generate-themes.ts"], root);
    await runNode(["scripts/tokens/generate-themes.ts", "--check"], root);
    const generatedPath = join(root, "apps/universal/src/theme/tokens.ts");
    await runNode(["verify.ts"], root);
    const source = await readFile(generatedPath, "utf8");
    // Deliberately swap a generated mapping, leaving the author input untouched.
    await writeFile(generatedPath, source.replace('Light: "dayPalette"', 'Light: "nightPalette"'));
    const mismatch = await runNode(["verify.ts"], root, [1]);
    assert.match(mismatch.stderr, /generated mapping matches raw manifest/u);
    const rejected = await runNode(["scripts/tokens/generate-themes.ts", "--check"], root, [1]);
    assert.match(rejected.stderr, /Generated themes are stale/u);
  }
});
