import assert from "node:assert/strict";

/** Positive control, written only into a disposable TEST copy. */
export function bundleControlLayout(layout: string): string {
  const anchor = "    <ThemeProvider>";
  assert.equal(layout.split(anchor).length, 2, "Expected exactly one layout anchor");
  return `import { createResourcesPreparation } from "live-module-updates/resources";\n${layout.replace(anchor, `${anchor}\n      <Text testID="native-lmu-control">{typeof createResourcesPreparation}</Text>`)}`;
}
