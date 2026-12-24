import { createMemoryDocumentStore } from "@starter/document/memory";
import { createFileDocumentStore } from "@starter/document/node";
import { runDocument } from "./run-document.js";

const [adapter, revision, title, path, ...extra] = process.argv.slice(2);
if (
  revision === undefined ||
  title === undefined ||
  extra.length > 0 ||
  (adapter !== "memory" && adapter !== "file") ||
  (adapter === "file" && path === undefined) ||
  (adapter === "memory" && path !== undefined)
) {
  process.stderr.write('Usage: demo memory REVISION "TITLE" | demo file REVISION "TITLE" PATH\n');
  process.exitCode = 2;
} else {
  const store =
    adapter === "file" && path !== undefined
      ? createFileDocumentStore(path)
      : createMemoryDocumentStore();
  const result = await runDocument(store, { expectedRevision: Number(revision), title });
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exitCode = result.status === "saved" ? 0 : result.status === "unavailable" ? 1 : 2;
}
