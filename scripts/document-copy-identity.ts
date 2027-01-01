import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export const documentIdentityPath =
  "packages/document-gm-contracts/src/features/document/contracts/identity.ts";
const documentIdentityBlock =
  /^export const documentIdentity = \{\n  namespace: "([a-z0-9-]+)",\n  productNamespace: "([a-z0-9-]+)",\n  packagePrefix: "([a-z0-9-]*)",\n  ownerAuthority: "([a-z0-9-]+)",\n  ownerPath: (\[\]|\["[a-z0-9-]+"\]),\n  journalId: (null|"[a-z0-9-]+"),\n\} as const;$/gmu;

export function sourceDocumentPrefix(source: string): string {
  const matches = [...source.matchAll(documentIdentityBlock)];
  assert.equal(matches.length, 1, "Document identity must contain one valid managed block.");
  const [, namespace, productNamespace, packagePrefix, authority, ownerPath, journalId] =
    matches[0] ?? [];
  const starter =
    namespace === "starter" &&
    productNamespace === "product" &&
    packagePrefix === "" &&
    authority === "starter" &&
    ownerPath === "[]" &&
    journalId === "null";
  const generated =
    namespace !== undefined &&
    /^p-[0-9a-f]{24}$/u.test(namespace) &&
    productNamespace === namespace &&
    authority === "product" &&
    ownerPath === `["${namespace}"]` &&
    journalId === `"${namespace}"` &&
    packagePrefix !== undefined &&
    /^[a-z][a-z0-9-]{0,11}-p-[0-9a-f]{24}-$/u.test(packagePrefix) &&
    packagePrefix.endsWith(`-${namespace}-`);
  assert.ok(starter || generated, "Document identity metadata is inconsistent.");
  return packagePrefix;
}

/** Give a new copy stable, literal identities without rewriting existing project state. */
function copyIdentity(projectId: string, scope: string) {
  assert.match(projectId, /^[a-z][a-z0-9-]{0,62}$/u, "Invalid project identity.");
  assert.match(scope, /^@[a-z0-9][a-z0-9-]{0,62}\/$/u, "Invalid project scope.");
  const hash = createHash("sha256").update(scope).update("\0").update(projectId).digest("hex");
  const namespace = `p-${hash.slice(0, 24)}`;
  return { namespace, packagePrefix: `${projectId.slice(0, 12)}-${namespace}-` };
}

/** Package-name base for a fresh copy of this Document template. */
export function documentCopyPackageBase(projectId: string, scope: string): string {
  return `${scope}${copyIdentity(projectId, scope).packagePrefix}`;
}

export function documentIdentityForCopy(source: string, projectId: string, scope: string): string {
  sourceDocumentPrefix(source);
  const { namespace, packagePrefix } = copyIdentity(projectId, scope);
  const block = `export const documentIdentity = {\n  namespace: "${namespace}",\n  productNamespace: "${namespace}",\n  packagePrefix: "${packagePrefix}",\n  ownerAuthority: "product",\n  ownerPath: ["${namespace}"],\n  journalId: "${namespace}",\n} as const;`;
  return source.replace(documentIdentityBlock, () => block);
}
