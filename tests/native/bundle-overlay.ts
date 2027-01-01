import assert from "node:assert/strict";

/** Positive control, written only into a disposable TEST copy. */
export function bundleControlLayout(layout: string): string {
  const anchor = "    <ThemeProvider>";
  assert.equal(layout.split(anchor).length, 2, "Expected exactly one layout anchor");
  return `import { createResourcesPreparation } from "live-module-updates/resources";\n${layout.replace(anchor, `${anchor}\n      <Text testID="native-lmu-control">{typeof createResourcesPreparation}</Text>`)}`;
}

/** Observe the actual resolver inputs only in a disposable TEST copy. */
export function bundleModeWitness(config: string): string {
  const anchor = "  const target = selectDocumentMetroModule({";
  assert.equal(config.split(anchor).length, 2, "Expected exactly one Metro resolver anchor");
  assert.ok(!config.includes("NATIVE_GRAPH_WITNESS:"), "Metro witness already exists");
  return config.replace(
    anchor,
    `  if (context.originModulePath === layout && moduleName === "../composition/createDocumentApi") {
    const observedIdentity = JSON.parse(readFileSync(path.join(root, "../../product-identity.json"), "utf8"));
    console.log("NATIVE_GRAPH_WITNESS:" + mode + ":" + platform + ":" + observedIdentity.channel + ":" + (process.env.EXPO_PUBLIC_DOCUMENT_LIVE ?? "absent"));
  }
${anchor}`,
  );
}
