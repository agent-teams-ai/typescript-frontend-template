import assert from "node:assert/strict";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function inspectMap(value: unknown): { found: boolean; sources: number } {
  assert.ok(record(value) && value.version === 3, "Invalid Expo source map");
  const hasSources = Object.hasOwn(value, "sources");
  const hasSections = Object.hasOwn(value, "sections");
  assert.notEqual(hasSources, hasSections, "Expected flat or indexed Expo source map");
  if (hasSources) {
    assert.ok(
      Array.isArray(value.sources) &&
        value.sources.every((path: unknown) => typeof path === "string" && path.length > 0),
      "Invalid source map sources",
    );
    assert.ok(
      value.sourceRoot === undefined || typeof value.sourceRoot === "string",
      "Invalid source map sourceRoot",
    );
    assert.ok(
      Array.isArray(value.names) && value.names.every((name: unknown) => typeof name === "string"),
      "Invalid source map names",
    );
    assert.equal(typeof value.mappings, "string", "Invalid source map mappings");
    const root = value.sourceRoot ?? "";
    return {
      found: value.sources.some(
        (path: string) =>
          `${root}/${path}`.includes("DocumentLiveTestHost") ||
          `${root}/${path}`.includes("DocumentBrowserHost") ||
          `${root}/${path}`.includes("live-module-updates"),
      ),
      sources: value.sources.length,
    };
  }
  assert.ok(Array.isArray(value.sections), "Invalid source map sections");
  let found = false;
  let sources = 0;
  let previousLine = -1;
  let previousColumn = -1;
  for (const section of value.sections) {
    assert.ok(
      record(section) && !Object.hasOwn(section, "url") && record(section.offset),
      "Invalid or external source map section",
    );
    const { line, column } = section.offset;
    assert.ok(
      typeof line === "number" &&
        typeof column === "number" &&
        Number.isSafeInteger(line) &&
        Number.isSafeInteger(column) &&
        line >= 0 &&
        column >= 0,
      "Invalid source map offset",
    );
    assert.ok(
      line > previousLine || (line === previousLine && column > previousColumn),
      "Source map offsets must increase",
    );
    previousLine = line;
    previousColumn = column;
    const inspected = inspectMap(section.map);
    found ||= inspected.found;
    sources += inspected.sources;
  }
  return { found, sources };
}

/** Validate every inline section and require source evidence; mappings themselves are not verified. */
export function sourceMapReferencesLiveHost(value: unknown): boolean {
  const result = inspectMap(value);
  assert.ok(result.sources > 0, "Source map has no source evidence");
  return result.found;
}
