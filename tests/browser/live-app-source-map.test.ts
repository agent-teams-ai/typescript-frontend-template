import assert from "node:assert/strict";
import { test } from "node:test";
import { sourceMapReferencesLiveHost } from "./live-app-source-map.ts";

const flat = (sources: string[]) => ({ version: 3, sources, names: [], mappings: "" });
const indexed = (...maps: unknown[]) => ({
  version: 3,
  sections: maps.map((map, line) => ({ offset: { line, column: 0 }, map })),
});

void test("flat and nested indexed source maps detect live host modules", () => {
  assert.equal(
    sourceMapReferencesLiveHost(indexed(flat(["app.ts"]), indexed(flat(["other.ts"])))),
    false,
  );
  assert.equal(
    sourceMapReferencesLiveHost(
      indexed(flat(["app.ts"]), indexed(flat(["DocumentLiveTestHost.web.ts"]))),
    ),
    true,
  );
  assert.equal(
    sourceMapReferencesLiveHost(flat(["node_modules/live-module-updates/index.js"])),
    true,
  );
  assert.equal(sourceMapReferencesLiveHost(flat(["composition/DocumentBrowserHost.web.ts"])), true);
});

void test("malformed and external sections fail even after a match", () => {
  assert.throws(() =>
    sourceMapReferencesLiveHost(
      indexed(flat(["DocumentLiveTestHost.web.ts"]), {
        version: 3,
        sections: [{ offset: { line: 0, column: 0 }, url: "https://example.invalid/map" }],
      }),
    ),
  );
  assert.throws(() =>
    sourceMapReferencesLiveHost({
      version: 3,
      sections: [{ offset: { line: -1, column: 0 }, map: flat([]) }],
    }),
  );
  assert.throws(() => sourceMapReferencesLiveHost({ version: 3, sources: [null] }));
  assert.throws(() => sourceMapReferencesLiveHost({ version: 3, sources: [], sections: [] }));
  assert.throws(() => sourceMapReferencesLiveHost({ version: 3 }));
});

void test("sourceRoot is included and empty evidence is rejected", () => {
  assert.equal(
    sourceMapReferencesLiveHost(
      indexed(flat([]), { ...flat(["index.js"]), sourceRoot: "node_modules/live-module-updates" }),
    ),
    true,
  );
  assert.throws(() => sourceMapReferencesLiveHost({ ...flat(["index.js"]), sourceRoot: null }));
  assert.throws(() => sourceMapReferencesLiveHost(indexed(flat([]), indexed(flat([])))));
  assert.throws(() => sourceMapReferencesLiveHost(flat([""])));
});

void test("section offsets are strictly ordered", () => {
  const section = (line: number, column: number) => ({
    offset: { line, column },
    map: flat(["app.js"]),
  });
  assert.equal(
    sourceMapReferencesLiveHost({
      version: 3,
      sections: [section(0, 0), section(0, 1), section(1, 0)],
    }),
    false,
  );
  assert.throws(() =>
    sourceMapReferencesLiveHost({ version: 3, sections: [section(0, 0), section(0, 0)] }),
  );
  assert.throws(() =>
    sourceMapReferencesLiveHost({ version: 3, sections: [section(1, 0), section(0, 1)] }),
  );
});

void test("flat map requires names and mappings with correct types", () => {
  assert.throws(() =>
    sourceMapReferencesLiveHost({ version: 3, sources: ["app.js"], mappings: "" }),
  );
  assert.throws(() => sourceMapReferencesLiveHost({ version: 3, sources: ["app.js"], names: [] }));
  assert.throws(() => sourceMapReferencesLiveHost({ ...flat(["app.js"]), names: [42] }));
  assert.throws(() => sourceMapReferencesLiveHost({ ...flat(["app.js"]), mappings: null }));
});
