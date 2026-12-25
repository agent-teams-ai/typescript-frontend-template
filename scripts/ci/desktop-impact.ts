/**
 * Decides whether a pull request can affect the desktop application. CI runs the copy from the base
 * branch before any installation, so this file may import only Node builtins.
 *
 * The list names what is safe to skip. Every other path, also a new one, runs the desktop test.
 */
import { text } from "node:stream/consumers";

const unaffected: readonly RegExp[] = [
  /^[^/]+\.md$/u,
  /^(?:apps|packages)\/.+\.md$/u,
  /^LICENSE$/u,
  /^(?:\.agents|\.docs-protocol|architecture|docs|intents|plans)\//u,
  /^tests\/(?:consumers|document|native|qualification)\//u,
];

export function desktopImpact(changed: readonly string[]): string {
  if (changed.length === 0) {
    return "affected: the list of changed files is empty";
  }
  const input = changed.find((path) => !unaffected.some((pattern) => pattern.test(path)));
  return input === undefined
    ? `not affected: none of the ${String(changed.length)} changed files is a desktop input`
    : `affected: ${JSON.stringify(input)}`;
}

if (import.meta.main) {
  // `git diff --name-only -z` ends every path with NUL.
  const paths = (await text(process.stdin)).split("\0").filter((path) => path !== "");
  process.stdout.write(`${desktopImpact(paths)}\n`);
}
