/** A synthetic FE6 qualification fixture, not an upgrade command for products. */
import { compileKnownFileTransactionPlan } from "@agent-teams/repository-mutation";
import { modularGuidance, predecessorGuidance } from "./copy-migration.ts";

const previous = predecessorGuidance;
const next = modularGuidance;

/** Compile against exact bytes. Any edit after preview is rejected by the shared kernel. */
export function compileGuidanceFixture(source: Uint8Array, mode: number) {
  // Keep a UTF-8 BOM, if present, as part of the unowned surrounding text.
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(source);
  const start = text.indexOf(previous);
  const targetStart = text.indexOf(next);
  if (start < 0 && targetStart >= 0 && targetStart === text.lastIndexOf(next)) {
    return null;
  }
  if (start < 0 || start !== text.lastIndexOf(previous) || targetStart >= 0) {
    throw new Error("The previous starter guidance does not match exactly once.");
  }
  const target = text.slice(0, start) + next + text.slice(start + previous.length);
  return compileKnownFileTransactionPlan({
    operations: [
      {
        path: "AGENTS.md",
        precondition: { state: "known-file", acceptedPreimages: [{ bytes: source, mode }] },
        postimage: { bytes: new TextEncoder().encode(target), mode },
      },
    ],
  });
}
