import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));

export interface ProductIdentity {
  readonly id: string;
  readonly channel: "development" | "preview" | "stable";
  readonly name: string;
  readonly release: {
    readonly desktopBundleId: string;
    readonly iosBundleIdentifier: string;
    readonly androidPackage: string;
    readonly urlScheme: string;
  };
}

type UncheckedRecord<T> = { readonly [Key in keyof T]?: unknown };

/** Identifiers are path components, never display names or caller-provided paths. */
export function parseProductIdentity(value: unknown): ProductIdentity {
  assert.ok(
    typeof value === "object" && value !== null && !Array.isArray(value),
    "PRODUCT_IDENTITY_INVALID: identity must be an object",
  );
  const input = value as UncheckedRecord<ProductIdentity>;
  assert.deepEqual(
    Object.keys(input).toSorted(),
    ["channel", "id", "name", "release"],
    "PRODUCT_IDENTITY_INVALID: unexpected identity fields",
  );
  assert.ok(
    typeof input.id === "string" && /^[a-z][a-z0-9-]{0,62}$/u.test(input.id),
    "PRODUCT_IDENTITY_INVALID: use a lowercase path-safe product ID",
  );
  assert.ok(
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/u.test(input.id),
    "PRODUCT_IDENTITY_INVALID: product ID is a reserved Windows path",
  );
  assert.ok(
    typeof input.channel === "string" &&
      ["development", "preview", "stable"].includes(input.channel),
    "PRODUCT_IDENTITY_INVALID: choose development, preview or stable",
  );
  assert.ok(
    typeof input.name === "string" && input.name.trim().length > 0,
    "PRODUCT_IDENTITY_INVALID: a display name is required",
  );
  assert.ok(
    typeof input.release === "object" && input.release !== null && !Array.isArray(input.release),
    "PRODUCT_IDENTITY_INVALID: release identifiers are required",
  );
  assert.deepEqual(
    Object.keys(input.release).toSorted(),
    ["androidPackage", "desktopBundleId", "iosBundleIdentifier", "urlScheme"],
    "PRODUCT_IDENTITY_INVALID: unexpected release fields",
  );
  const release = input.release as UncheckedRecord<ProductIdentity["release"]>;
  for (const key of ["desktopBundleId", "iosBundleIdentifier", "androidPackage"] as const) {
    const pattern =
      key === "androidPackage"
        ? /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/u
        : /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/u;
    assert.ok(
      typeof release[key] === "string" && pattern.test(release[key]),
      `PRODUCT_IDENTITY_INVALID: ${key}`,
    );
  }
  assert.ok(
    typeof release.urlScheme === "string" && /^[a-z][a-z0-9+-]*$/u.test(release.urlScheme),
    "PRODUCT_IDENTITY_INVALID: urlScheme",
  );
  return input as ProductIdentity;
}

export async function readProductIdentity(root = repositoryRoot): Promise<ProductIdentity> {
  return parseProductIdentity(
    JSON.parse(await readFile(join(root, "product-identity.json"), "utf8")),
  );
}

export const desktopPackageName = (identity: ProductIdentity): string =>
  `${identity.id}-${identity.channel}`;

/** A local unsigned package is useful; shipping still requires product-owned release IDs. */
export function assertReleaseIdentity(identity: ProductIdentity): void {
  assert.notEqual(
    identity.channel,
    "development",
    "RELEASE_IDENTITY_SAMPLE: select a release channel",
  );
  assert.notEqual(
    identity.id,
    "typescript-frontend-template",
    "RELEASE_IDENTITY_SAMPLE: product ID",
  );
  for (const [key, value] of Object.entries(identity.release)) {
    assert.ok(
      !/^(?:(?:org|com)\.example(?:\.|$)|example(?:-|$))/u.test(value),
      `RELEASE_IDENTITY_SAMPLE: replace ${key} with a product-owned identifier`,
    );
  }
}
