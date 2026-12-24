import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, sep } from "node:path";
import test from "node:test";
import { repositoryRoot, runNode } from "../scripts/command.ts";
import {
  digest,
  isRecord,
  pluginAuthorProvenance,
  qualifyPluginAuthor,
  readRecord,
} from "../scripts/plugin-author.ts";

type AuthorProfile = Awaited<ReturnType<typeof qualifyPluginAuthor>>;

async function checkReceiverContract(profile: AuthorProfile): Promise<void> {
  const path = join(profile.project, "src/receiver-contract-control.ts");
  // The actual installed declarations must reject each explicit receiver while
  // still accepting ordinary functions and explicitly bound implementations.
  const source = `import type { QuotaPlugin, QuotaSettings, ReviewPlugin, ReviewSettings } from "@ef-qualification/document-review-contract";
const owner = {
  prefix: "bound: ",
  review(this: { prefix: string }, title: string, _settings: ReviewSettings) { return this.prefix + title; },
  format(this: { prefix: string }, finding: string) { return this.prefix + finding; },
};
const ordinary: ReviewPlugin["review"] = (title, _settings) => title;
const boundReview: ReviewPlugin["review"] = owner.review.bind(owner);
const boundFormat: NonNullable<Parameters<ReviewPlugin["review"]>[2]> = owner.format.bind(owner);
const closureReceiver: Parameters<ReviewPlugin["publishFinding"]>[1] = finding => finding.length > 0;
// @ts-expect-error The Host supplies no receiver to an exported review operation.
const receiverReview: ReviewPlugin["review"] = function(this: { prefix: string }, _title: string, _settings: ReviewSettings) { return this.prefix; };
// @ts-expect-error Finding publication also has no caller-supplied receiver.
const receiverPublish: ReviewPlugin["publishFinding"] = function(this: { allowed: boolean }, _finding: string) { return this.allowed; };
// @ts-expect-error Quota exports must work without a caller-supplied receiver.
const receiverQuota: QuotaPlugin["admitQueue"] = function(this: { allowed: boolean }, _queue: string, occupied: number, settings: QuotaSettings) { return { allowed: this.allowed, free: settings.capacity - occupied }; };
// @ts-expect-error Format callbacks must be closures or explicitly bound methods.
const receiverFormat: NonNullable<Parameters<ReviewPlugin["review"]>[2]> = function(this: { prefix: string }, finding: string) { return this.prefix + finding; };
// @ts-expect-error Effect receiver callbacks have the same receiver-free calling convention.
const receiverFinding: Parameters<ReviewPlugin["publishFinding"]>[1] = function(this: { allowed: boolean }, _finding: string) { return this.allowed; };
void [ordinary, boundReview, boundFormat, closureReceiver, receiverReview, receiverPublish, receiverQuota, receiverFormat, receiverFinding];
`;
  await writeFile(path, source, { flag: "wx" });
  try {
    await runNode(
      [join(profile.kit, "node_modules/typescript/bin/tsc"), "--project", "tsconfig.json"],
      profile.project,
      [0],
      profile.node,
      profile.options,
    );
  } finally {
    await rm(path);
  }
}

function checkInstalledJourney(evidence: Record<string, unknown>): void {
  assert.ok(isRecord(evidence.installed) && isRecord(evidence.restart));
  assert.notEqual(evidence.installed.processId, evidence.restart.processId);
  assert.equal(evidence.installed.checkpoint, evidence.restart.checkpoint);
  assert.ok(isRecord(evidence.installed.conformance));
  assert.equal(evidence.installed.conformance.totalCases, 28);
  assert.ok(isRecord(evidence.installed.lifecycle));
  assert.equal(evidence.installed.lifecycle.receipt, "committed");
  assert.equal(evidence.installed.lifecycle.incompatible, "unsupported-required-revision");
  assert.equal(evidence.installed.lifecycle.replacementDigest, evidence.signedArtifact);
  assert.ok(isRecord(evidence.restart.restart));
  assert.equal(evidence.restart.restart.originalReceiptReplayed, true);
  assert.equal(evidence.restart.restart.stagingEmpty, true);
}

function evidenceRecords(values: unknown): readonly Record<string, unknown>[] {
  assert.ok(Array.isArray(values));
  const entries: readonly unknown[] = values;
  return entries.map((entry) => {
    assert.ok(isRecord(entry));
    return entry;
  });
}

function assertDigest(value: unknown): asserts value is string {
  assert.ok(typeof value === "string");
  assert.match(value, /^sha256:[0-9a-f]{64}$/u);
}

function checkMultiDomainSelection(observed: Record<string, unknown>): string {
  const selection = observed.multiSelection;
  assert.ok(isRecord(selection));
  const initial = evidenceRecords(selection.initial);
  const replacement = evidenceRecords(selection.replacement);
  const ids = ["publisher/fixture/a", "publisher/fixture/b", "publisher/fixture/c"];
  assert.deepEqual(
    initial.map((entry) => entry.id),
    ids,
  );
  assert.deepEqual(
    replacement.map((entry) => entry.id),
    ids,
  );
  const [shared, review, quota] = initial;
  const [nextShared, nextReview, nextQuota] = replacement;
  assert.ok(shared !== undefined && review !== undefined && quota !== undefined);
  assert.ok(nextShared !== undefined && nextReview !== undefined && nextQuota !== undefined);
  for (const entry of [...initial, ...replacement]) {
    assert.equal(entry.publisher, "publisher/fixture");
    assert.equal(entry.target, "node/linux/x64");
    assertDigest(entry.digest);
  }
  assert.deepEqual(nextShared, shared);
  assert.deepEqual(nextQuota, quota);
  assert.equal(review.version, "1.0.0");
  assert.equal(nextReview.version, "2.0.0");
  assert.notEqual(review.digest, nextReview.digest);
  assert.deepEqual(selection.delta, [{ id: review.id, action: "replace" }]);
  assert.equal(selection.independentClosurePreserved, true);
  assert.equal(selection.sharedArtifact, shared.digest);
  assert.deepEqual(selection.lifecycle, {
    reviewEvaluations: 2,
    quotaEvaluations: 1,
    quotaHeadUnchanged: true,
    quotaResourceRetained: true,
    quotaDrained: true,
    reviewUsefulAfterRemoval: true,
    releasedFiles: 3,
  });
  assert.deepEqual(selection.refusedBeforeCapture, ["duplicate-domain", "outdated-basis"]);
  assertDigest(review.digest);
  return review.digest;
}

async function checkCompatibility(
  profile: AuthorProfile,
  observed: Record<string, unknown>,
): Promise<void> {
  const originalReview = checkMultiDomainSelection(observed);
  const compatibility = observed.compatibility;
  assert.ok(isRecord(compatibility) && isRecord(compatibility.baseline));
  const baseline = compatibility.baseline;
  assert.equal(baseline.source, "246fb4b1fd34623d2733ad72d7640e7318384c5d");
  assert.equal(baseline.run, 49047313705);
  assert.equal(baseline.artifact, 16647558246);
  assert.equal(
    baseline.authorArchive,
    "sha256:d364aeb0c7ee5f22470064cf2288d23f2c3a3e09d0645d05dbfcbd9c496ba640",
  );
  assert.equal(
    digest(
      await readFile(
        join(profile.kit, "archives", "ef-qualification-document-review-author-0.0.0.tgz"),
      ),
    ),
    baseline.authorArchive,
  );
  assert.equal(
    baseline.semanticContractArchive,
    "sha256:" + pluginAuthorProvenance.contract.sha256,
  );
  assert.equal(
    baseline.executable,
    "sha256:3646459cf41b2c44e7bf81904ca8e71e3181eb7d586d37101a698c2a987885a9",
  );
  assert.equal(baseline.currentAuthoredReference, baseline.executable);
  assert.equal(
    baseline.declarations,
    "sha256:11ca6c44f5e5edb73d704dfdd54c59e1ae853880b19b4d2d39e11162933f6c5b",
  );
  assert.equal(compatibility.oldBytesUsed, true);
  assertDigest(baseline.previousSignedArtifact);
  assertDigest(compatibility.newSignedDigest);
  assert.notEqual(compatibility.newSignedDigest, baseline.previousSignedArtifact);
  assert.equal(compatibility.newMultiSignedDigest, originalReview);
}

async function checkProjectJourney(profile: AuthorProfile): Promise<void> {
  const project = profile.evidence.project;
  assert.ok(isRecord(project) && isRecord(project.journey));
  const manifest = await readRecord(join(profile.projectSource, "project.json"));
  assert.equal(project.profile, pluginAuthorProvenance.project.profile);
  assert.deepEqual(project.lmu, {
    version: pluginAuthorProvenance.project.lmu.version,
    sha256: `sha256:${pluginAuthorProvenance.project.lmu.sha256}`,
  });
  assert.equal(project.lock, `sha256:${pluginAuthorProvenance.project.lockSha256}`);
  assert.deepEqual(project.sources, manifest.sources);
  const compilerInputs = project.journey.compilerInputs;
  assert.ok(isRecord(manifest.sources) && Array.isArray(compilerInputs));
  assert.ok(compilerInputs.every((input): input is string => typeof input === "string"));
  assert.deepEqual(compilerInputs.toSorted(), Object.keys(manifest.sources).toSorted());
  assert.ok(isRecord(profile.evidence.installed));
  assert.notEqual(project.journey.pid, profile.evidence.installed.processId);
  const observed = project.journey.observed;
  assert.ok(isRecord(observed));
  assert.equal(observed.completeCandidateCaptures, 3);
  assert.equal(observed.callerSnapshotPreserved, true);
  assert.equal(observed.plannerSnapshotPreserved, true);
  assert.equal(observed.unsupportedEvaluations, 0);
  assert.equal(observed.alteredPlanRefused, "refused");
  assert.equal(observed.lateSelectionAfterStart, true);
  assert.equal(observed.retainedA, "Title length 90 exceeds 80");
  assert.equal(observed.activeB, "Title length 9 exceeds 5");
  assert.equal(observed.configurationOnly, "Title length 7 exceeds 6");
  assert.equal(observed.stalePublication, "stale-project-basis");
  assert.equal(observed.receiverRevocationPreserved, true);
  assert.equal(observed.sameDomainGenerationDifferentInstallations, true);
  assert.equal(observed.disabledReason, "boundary-closed");
  assert.equal(observed.normalRemovedFiles, 5);
  assert.equal(observed.borrowedDataPreserved, true);
  assert.deepEqual(observed.acceptedFindings, ["Title length 9 exceeds 5"]);
  assert.ok(isRecord(observed.synchronousCloseFailure) && isRecord(observed.initialFailure));
  assert.equal(observed.synchronousCloseFailure.originalCloseCalls, 1);
  assert.equal(observed.synchronousCloseFailure.originalRejectionRetained, true);
  assert.equal(observed.initialFailure.originalCleanup, "incomplete");
  assert.equal(observed.initialFailure.retainedDescriptor, true);
  assert.equal(observed.initialFailure.closeAttempts, 1);
  assert.equal(observed.initialFailure.emergencyPhysicalCloseOnly, true);
  await checkCompatibility(profile, observed);
}

async function checkDependencyClosure(
  profile: AuthorProfile,
  evidence: Record<string, unknown>,
  output: string,
): Promise<void> {
  assert.equal(evidence.status, "passed");
  assert.equal(evidence.kitManifest, "sha256:" + pluginAuthorProvenance.kitManifestSha256);
  assert.ok(isRecord(evidence.dependencies));
  assert.equal(evidence.dependencies.profile, "strip-ansi-v1");
  assertDigest(evidence.dependencies.lock);
  const packages = {
    "strip-ansi": {
      version: "7.2.0",
      integrity:
        "sha512-yDPMNjp4WyfYBkHnjIRLfca1i6KMyGCtsVgoKe/z1+6vukgaENdgGBZt+ZmKPc4gavvEZ5OgHfHdrazhgNyG7w==",
    },
    "ansi-regex": {
      version: "6.3.0",
      integrity:
        "sha512-WpDfL7NO6j7tH88IDBNVdUJxDh9nmCteAVW9dsep846XdwF4naCBK+/tGLX3KJgcpgMRXCFlTM2hKGoK9FsdrQ==",
    },
  };
  const notice = "sha256:5c932d88256b4ab958f64a856fa48e8bd1f55bc1d96b8149c65689e0c61789d3";
  assert.deepEqual(evidence.dependencies.packages, packages);
  assert.deepEqual(evidence.dependencies.licenses, { "strip-ansi": notice, "ansi-regex": notice });
  assert.deepEqual(evidence.dependencies.inputs, [
    {
      path: "ansi-regex/index.js",
      digest: "sha256:2a559673ea6761000b019f83b538a6912cc11d62c72c192c8edea0ced9c77973",
    },
    {
      path: "strip-ansi/index.js",
      digest: "sha256:9ff7e1abf2727fbf9854a9dfcc1e69d1f9a0b23ccc0649269fc1c4fa8e44bd79",
    },
  ]);
  assert.equal(
    digest(await readFile(join(output, "ef-qualification-external-review-author-0.0.0.tgz"))),
    evidence.archive,
  );
  assertDigest(evidence.executable);
  assert.notEqual(evidence.executable, profile.evidence.executable);
  checkInstalledJourney(evidence);
  await checkProjectJourney({ ...profile, evidence });
}

async function checkDependencyAuthor(profile: AuthorProfile): Promise<void> {
  const source = join(profile.output, "dependency-source");
  const output = join(profile.output, "dependency-result");
  await mkdir(source);
  await copyFile(join(profile.project, "src/title-finding.ts"), join(source, "title-finding.ts"));
  const index = await readFile(join(profile.project, "src/index.ts"), "utf8");
  const membership = "settings.queues.includes(queue)";
  assert.ok(index.includes(membership));
  const authored =
    'import stripAnsi from "strip-ansi";\n' +
    index.replace(membership, "stripAnsi(queue) === queue && " + membership);
  await writeFile(join(source, "index.ts"), authored);
  const command = (target: string) => [
    profile.cli,
    "--source",
    source,
    "--output",
    target,
    "--tools",
    profile.tools,
    "--dependency-profile",
    "strip-ansi-v1",
  ];
  await runNode(command(output), profile.project, [0], profile.node, profile.options);
  const evidence = await readRecord(join(output, "authoring-evidence.json"));
  await checkDependencyClosure(profile, evidence, output);

  // The dependency profile must not silently expand the allowed runtime imports.
  const refused = join(profile.output, "dependency-refused");
  await writeFile(
    join(source, "index.ts"),
    authored + '\nexport { reviewSettings } from "' + pluginAuthorProvenance.contract.name + '";\n',
  );
  await runNode(command(refused), profile.project, [1], profile.node, profile.options);
  const failure = await readRecord(join(refused, "authoring-failure.json"));
  assert.equal(failure.status, "failed");
  assert.equal(failure.reason, "runtime-import");
  assert.deepEqual(await readdir(refused), ["authoring-failure.json"]);
}

async function retainAvailableEvidence(output: string, retained: string): Promise<void> {
  await mkdir(retained);
  for (const [source, name] of [
    ["result/authoring-evidence.json", "authoring-evidence.json"],
    [
      "result/ef-qualification-external-review-author-0.0.0.tgz",
      "ef-qualification-external-review-author-0.0.0.tgz",
    ],
    ["result/authoring-failure.json", "initial-authoring-failure.json"],
    ["refused-result/authoring-failure.json", "authoring-failure.json"],
    ["dependency-result/authoring-evidence.json", "dependency-authoring-evidence.json"],
    [
      "dependency-result/ef-qualification-external-review-author-0.0.0.tgz",
      "dependency-author.tgz",
    ],
    ["dependency-result/authoring-failure.json", "dependency-authoring-failure.json"],
    ["dependency-refused/authoring-failure.json", "dependency-runtime-import-refusal.json"],
    ["provenance.json", "provenance.json"],
  ] as const) {
    try {
      await copyFile(join(output, source), join(retained, name));
    } catch (error) {
      if (!isRecord(error) || error.code !== "ENOENT") {
        throw error;
      }
    }
  }
}

await test(
  "the template author works from a retained standalone kit with an independent editable project",
  { timeout: 600_000 },
  async (context) => {
    const pnpm = process.env.TEMPLATE_PLUGIN_PNPM;
    assert.ok(
      pnpm !== undefined && isAbsolute(pnpm),
      "Set TEMPLATE_PLUGIN_PNPM to the absolute pnpm11.20.0 executable.",
    );
    const retained = process.env.TEMPLATE_PLUGIN_EVIDENCE;
    assert.ok(
      retained === undefined || isAbsolute(retained),
      "TEMPLATE_PLUGIN_EVIDENCE must be a new absolute directory.",
    );
    const temporary = await mkdtemp(join(tmpdir(), "template-plugin-author-"));
    const output = join(temporary, "independent-profile");
    let completed = false;
    context.after(async () => {
      const failures: [string, unknown][] = [];
      try {
        if (retained !== undefined) {
          await retainAvailableEvidence(output, retained);
        }
      } catch (error) {
        failures.push(["Evidence retention", error]);
      }
      try {
        await rm(temporary, { recursive: true, force: true });
      } catch (error) {
        failures.push(["Temporary cleanup", error]);
      }
      for (const [operation, error] of failures) {
        context.diagnostic(`${operation} also failed: ${String(error)}`);
      }
      if (completed && failures.length > 0) {
        throw new AggregateError(
          failures.map(([, error]) => error),
          "Plugin evidence retention or temporary cleanup failed.",
        );
      }
    });
    const tools = process.env.TEMPLATE_PLUGIN_TOOLS;
    const profile = await qualifyPluginAuthor({
      output,
      node: process.env.TEMPLATE_PLUGIN_NODE ?? process.execPath,
      pnpm,
      ...(tools === undefined ? {} : { tools }),
    });
    const metadata = await readRecord(join(profile.project, "package.json"));
    assert.ok(isRecord(metadata.devDependencies));
    assert.deepEqual(Object.keys(metadata.devDependencies), [pluginAuthorProvenance.contract.name]);
    const semanticDependency = metadata.devDependencies[pluginAuthorProvenance.contract.name];
    assert.ok(typeof semanticDependency === "string" && semanticDependency.startsWith("file:"));
    assert.equal(metadata.dependencies, undefined);
    const lock = await readFile(join(profile.project, "pnpm-lock.yaml"), "utf8");
    for (const forbidden of [
      "@extension-foundation/",
      "@get-modular/",
      "live-module-updates",
      "effect@",
      "typescript@",
      "node-or-bun",
    ]) {
      assert.ok(!lock.includes(forbidden), `The author must not acquire ${forbidden}`);
    }
    assert.ok(profile.compilerFiles.includes("document-review-contract"));
    assert.ok(!profile.compilerFiles.includes(repositoryRoot));
    for (const file of profile.compilerFiles.trim().split("\n")) {
      assert.ok(
        file.startsWith(profile.output + sep),
        "The editable project must typecheck without either producer checkout.",
      );
    }
    const evidence = profile.evidence;
    assert.ok(isRecord(evidence.source));
    const sourceFiles = await Promise.all(
      ["index.ts", "title-finding.ts"].map(async (path) => {
        const original = await readFile(join(repositoryRoot, "examples/plugin-author/src", path));
        assert.deepEqual(await readFile(join(profile.project, "src", path)), original);
        return { path, digest: digest(original) };
      }),
    );
    assert.deepEqual(evidence.source.files, sourceFiles);
    assert.equal(
      digest(
        await readFile(join(profile.result, "ef-qualification-external-review-author-0.0.0.tgz")),
      ),
      evidence.archive,
    );
    checkInstalledJourney(evidence);
    await checkReceiverContract(profile);
    await checkProjectJourney(profile);
    await checkDependencyAuthor(profile);

    const helper = join(profile.project, "src/title-finding.ts");
    const original = await readFile(helper, "utf8");
    assert.ok(original.includes("title.length"));
    await writeFile(helper, original.replace("title.length", "Array.from(title).length"));
    const refused = join(profile.output, "refused-result");
    await runNode(
      [
        profile.cli,
        "--source",
        join(profile.project, "src"),
        "--output",
        refused,
        "--tools",
        profile.tools,
      ],
      profile.project,
      [1],
      profile.node,
      profile.options,
    );
    const failure = await readRecord(join(refused, "authoring-failure.json"));
    assert.equal(failure.status, "failed");
    assert.equal(failure.reason, "semantic-case-failed");
    assert.equal(failure.contractCase, "utf16-over-limit");
    assert.deepEqual(await readdir(refused), ["authoring-failure.json"]);
    context.diagnostic(
      JSON.stringify({
        profile: pluginAuthorProvenance.profile,
        kit: pluginAuthorProvenance.sha256,
        totalCases: 28,
        receiverTypeControls: 5,
        independentDomains: 2,
        oldExecutableCompatibility: true,
        dependencyProfile: "strip-ansi-v1",
        projectProfile: pluginAuthorProvenance.project.profile,
        projectLmu: pluginAuthorProvenance.project.lmu.version,
        knownBadControl: failure.contractCase,
      }),
    );
    completed = true;
  },
);
