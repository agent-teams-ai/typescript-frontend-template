import assert from "node:assert/strict";
import test from "node:test";
import { desktopImpact } from "../../scripts/ci/desktop-impact.ts";

await test("only changes that are known to be unrelated skip the desktop test", () => {
  const unrelated = ["README.md", "docs/README.md", "tests/document/store-contract.ts"];
  assert.match(desktopImpact(unrelated), /^not affected: none of the 3 /u);
  for (const input of [
    "apps/desktop/src/main.ts",
    "apps/universal/app/index.tsx",
    "packages/document/src/features/document/domain/title.ts",
    "tests/browser/desktop-smoke.ts",
    "tokens/brands.json",
    "vendor/ui-foundation/provenance.json",
    "pnpm-lock.yaml",
    ".node-version",
    ".github/workflows/ci.yml",
    "scripts/ci/desktop-impact.ts",
    "a-new-directory/docs/README.md",
  ]) {
    assert.equal(desktopImpact([...unrelated, input]), `affected: ${JSON.stringify(input)}`);
  }
});

await test("an empty change list runs the desktop test", () => {
  assert.match(desktopImpact([]), /^affected: /u);
});
