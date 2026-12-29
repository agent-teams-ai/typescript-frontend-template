import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const pin = JSON.parse(
  await readFile(new URL("architecture/consumer-module-standard.json", root), "utf8"),
) as {
  standard: { commit: string; sha256: string };
  retainedEvidence: { path: string; sha256: string };
};
const commit = "1f16208af765a163af63b6076f3e923ed4aae30e";
const digest = "71911b822e9de8ec3124bf53151429a84e48b39f999bcf390bbc75e898ae6f2f";
const evidence = "architecture/standards/get-modular-common-assembly-1f16208.md";

if (
  pin.standard.commit !== commit ||
  pin.standard.sha256 !== digest ||
  pin.retainedEvidence.path !== evidence ||
  pin.retainedEvidence.sha256 !== digest
) {
  throw new Error("Consumer Module Standard pin changed without updating its reviewed gate.");
}
const actual = createHash("sha256")
  .update(await readFile(new URL(evidence, root)))
  .digest("hex");
if (actual !== digest) {
  throw new Error("Retained Consumer Module Standard evidence has changed.");
}
