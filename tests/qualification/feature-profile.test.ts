import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { checkFeatureProfileModule, readFeatureProfile } from "../../scripts/feature-profile.ts";
import { cleanPackages } from "../../scripts/clean.ts";
import { assertPackedConsumerCoverage, readObject } from "../../scripts/artifacts.ts";

const orders = "src/features/orders";
const billing = "src/features/billing";
const orderApi = `${orders}/application/read.ts`;
const billingApi = `${billing}/application/api.ts`;
const orderTest = "tests/features/orders/read.test.ts";

function feature(root: string, roles = ["application"]) {
  return {
    id: root === orders ? "orders" : "billing",
    root,
    layers: roles.map((role) => ({ role, root: `${root}/${role}` })),
  };
}

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "starter-fms-profile-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const module: Record<string, unknown> = {
    id: "example",
    role: "portable-feature",
    root: ".",
    sourceRoot: "src",
    featuresRoots: ["src/features"],
    features: [feature(orders), feature(billing, ["application", "domain", "testing"])],
    publicApi: [orderApi, billingApi],
    compositionSurfaces: [],
    moduleComposition: [],
    useEdges: [{ from: "orders", to: "billing" }],
    testRoots: ["tests"],
    featureTests: { testRoots: ["tests/features"], testFeaturesRoot: "tests/features" },
  };
  const write = async (path: string, source: string) => {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, source);
  };
  const read = async () => {
    await write(
      "architecture/feature-module-standard.json",
      JSON.stringify({
        standard: { id: "agent-teams.feature-module-standard", version: "v1.1", digest: "fixture" },
        topology: { sourcePolicy: "architecture/source.yaml" },
        applicationRoots: [],
        modules: [module],
      }),
    );
    const profile = await readFeatureProfile(root);
    const selected = profile.modules[0];
    assert.ok(selected);
    return selected;
  };
  await write(
    orderApi,
    'import { amount } from "../../billing/application/api.ts";\nexport const read = () => amount;\n',
  );
  await write(billingApi, "export const amount = 42;\n");
  await write(`${billing}/domain/private.ts`, "export const privateAmount = 43;\n");
  await write(`${billing}/testing/fixture.ts`, "export const exampleAmount = 44;\n");
  await write(
    orderTest,
    'import { amount } from "../../../src/features/billing/application/api.ts";\nexport const expected = amount;\n',
  );
  return {
    root,
    module,
    write,
    read,
    check: async () => checkFeatureProfileModule(root, await read()),
  };
}

await test("the profile requires an explicit graph and rejects unsupported ownership fields", async (t) => {
  const f = await fixture(t);
  delete f.module.useEdges;
  await assert.rejects(f.read(), /must declare useEdges/);
  f.module.useEdges = [];
  f.module.featureDependencies = [];
  await assert.rejects(f.read(), /Unsupported FMS profile fields: featureDependencies/);
  delete f.module.featureDependencies;
  delete f.module.featureTests;
  await assert.rejects(f.read(), /must explicitly select their native featureTests/);
});

await test("the real adapter enforces declared use and curated internal APIs", async (t) => {
  const f = await fixture(t);
  f.module.useEdges = [];
  const refused = await f.check();
  assert.equal(refused.ok, false);
  assert.ok(refused.diagnostics.some(({ code }) => code === "use-undeclared"));
  f.module.useEdges = [{ from: "orders", to: "billing" }];
  assert.equal((await f.check()).ok, true);
  f.module.publicApi = [orderApi];
  assert.ok((await f.check()).diagnostics.some(({ code }) => code === "deep-import"));
  f.module.internalApi = [billingApi];
  assert.equal((await f.check()).ok, true);
  f.module.featuresRoots = ["src/wrong-features"];
  assert.ok((await f.check()).diagnostics.some(({ code }) => code === "feature-root-placement"));
});

await test("feature-owned tests reach only native curated surfaces and keep their declared owner", async (t) => {
  const f = await fixture(t);
  const allowed = await f.check();
  assert.equal(allowed.ok, true);
  assert.equal(allowed.metrics.find(({ id }) => id === "orders")?.testFiles, 1);
  await f.write(
    orderTest,
    'import { privateAmount } from "../../../src/features/billing/domain/private.ts";\nexport const expected = privateAmount;\n',
  );
  assert.ok((await f.check()).diagnostics.some(({ code }) => code === "deep-import"));
  await f.write(
    orderTest,
    'import { exampleAmount } from "../../../src/features/billing/testing/fixture.ts";\nexport const expected = exampleAmount;\n',
  );
  assert.ok((await f.check()).diagnostics.some(({ code }) => code === "deep-import"));
  f.module.testing = [`${billing}/testing/fixture.ts`];
  assert.equal((await f.check()).ok, true);
  f.module.featureTests = { testRoots: ["tests/features"], testFeaturesRoot: "tests/unmapped" };
  await assert.rejects(f.check(), /Test files require a feature root or testFeaturesRoot mapping/);
  f.module.featureTests = { testRoots: ["foreign-tests"], testFeaturesRoot: "foreign-tests" };
  await assert.rejects(f.read(), /must belong to the module testRoots census/);
});

await test("native sub-feature republication and visibility survive the profile adapter", async (t) => {
  const f = await fixture(t);
  const discounts = `${orders}/features/discounts`;
  const discountApi = `${discounts}/application/api.ts`;
  f.module.features = [
    feature(orders),
    feature(billing, ["application", "domain", "testing"]),
    { ...feature(discounts), id: "orders/discounts" },
  ];
  f.module.publicApi = [orderApi, billingApi, discountApi];
  f.module.useEdges = [{ from: "orders", to: "orders/discounts" }];
  await f.write(discountApi, "export const discount = 2;\n");
  await f.write(orderApi, 'export { discount } from "../features/discounts/application/api.ts";\n');
  assert.ok((await f.check()).diagnostics.some(({ code }) => code === "republication-undeclared"));
  f.module.republications = [{ from: "orders", to: "orders/discounts", surface: "public" }];
  assert.equal((await f.check()).ok, true);
  await f.write(
    billingApi,
    'import { discount } from "../../orders/features/discounts/application/api.ts";\nexport const amount = discount;\n',
  );
  assert.ok((await f.check()).diagnostics.some(({ code }) => code === "not-visible"));
});

await test("composition contracts stay unavailable to application code", async (t) => {
  const f = await fixture(t);
  f.module.features = [
    feature(orders),
    feature(billing, ["application", "domain", "testing", "composition"]),
  ];
  const descriptor = `${billing}/composition/descriptor.ts`;
  await f.write(descriptor, "export const dependency = 1;\n");
  await f.write(
    orderApi,
    'import { dependency } from "../../billing/composition/descriptor.ts";\nexport const read = () => dependency;\n',
  );
  f.module.compositionContract = [descriptor];
  const refused = await f.check();
  assert.equal(refused.ok, false);
  assert.ok(refused.diagnostics.some(({ code }) => code === "composition-contract-layer"));
});

await test("declared library growth uses the same cleanup and installed-consumer ownership", async (t) => {
  const f = await fixture(t);
  await f.read();
  const path = "architecture/feature-module-standard.json";
  const profile = await readObject(join(f.root, path));
  const packages = ["packages/first", "packages/second"];
  const modules = packages.map((root, index) => ({
    ...f.module,
    id: `library-${index}`,
    root,
  }));
  await f.write(path, JSON.stringify({ ...profile, modules }));
  for (const root of packages) {
    await f.write(`${root}/package.json`, "{}");
    await f.write(`${root}/src/index.ts`, "export const value = 42;\n");
    await f.write(`${root}/dist/stale.js`, "stale");
    await f.write(`${root}/.cache/stale`, "stale");
  }
  await f.write("unowned/dist/keep.js", "keep");
  // A bad later root must not cause partially completed cleanup.
  await f.write(
    path,
    JSON.stringify({ ...profile, modules: [...modules, { ...f.module, root: "unowned" }] }),
  );
  await assert.rejects(cleanPackages(f.root));
  assert.equal(await readFile(join(f.root, "packages/first/dist/stale.js"), "utf8"), "stale");
  await f.write(path, JSON.stringify({ ...profile, modules }));
  await cleanPackages(f.root);
  for (const root of packages) {
    await assert.rejects(lstat(join(f.root, root, "dist")), { code: "ENOENT" });
    await assert.rejects(lstat(join(f.root, root, ".cache")), { code: "ENOENT" });
    assert.equal(
      await readFile(join(f.root, root, "src/index.ts"), "utf8"),
      "export const value = 42;\n",
    );
  }
  assert.equal(await readFile(join(f.root, "unowned/dist/keep.js"), "utf8"), "keep");
  const first = { id: "first", name: "@example/first", archive: "first.tgz" };
  const second = { id: "second", name: "@example/second", archive: "second.tgz" };
  const missingConsumer = () => {
    assertPackedConsumerCoverage([first, second], [[first]]);
  };
  assert.throws(missingConsumer, /Packed packages need an installed consumer: second/u);
  assertPackedConsumerCoverage([first, second], [[first], [first, second]]);
});
