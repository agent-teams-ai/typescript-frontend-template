/** A synthetic FE6 qualification fixture, not an upgrade command for products. */
import { compileKnownFileTransactionPlan } from "@agent-teams/repository-mutation";

// The exact passage in the previous starter, 37a137771214c6ca29c47f36c2b0b3226eee80ae.
const previous = `The stack and the scope of this template are decided in
[ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md). Module composition,
live updates and plugins are not part of it: do not add them back, use the backend
template as their example. The same decision records the restart fallback to the
[live-update-first rule](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#live-update-first-start-here).`;

const next = `The UI stack is recorded in [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md).
The owner has directed the modular frontend described in [the implementation plan](IMPLEMENTATION_PLAN.md#required-modular-frontend).
[ADR-0004](docs/decisions/0004-modular-frontend-foundation.md) records the accepted successor.
Qualify Get Modular, live replacement and extension admission on each supported host.`;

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
