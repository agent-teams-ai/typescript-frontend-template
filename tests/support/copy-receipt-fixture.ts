import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createCopyDestination } from "../../scripts/copy-receipt.ts";

export const firstId = "00000000-0000-4000-8000-000000000001";
export const secondId = "00000000-0000-4000-8000-000000000002";
export const receiptDirectory = ".template-copy-receipts";

export async function cleanup(parent: string) {
  if (process.env.COPY_RECEIPT_TEST_KEEP !== "1") {
    await rm(parent, { recursive: true, force: true });
  }
}

export async function syntheticRoot(parent: string, name: string) {
  const root = join(parent, name);
  const writer = await createCopyDestination(root);
  await writeFile(join(root, "package.json"), '{"name":"@synthetic/example"}\n');
  await writeFile(join(root, "pnpm-workspace.yaml"), "packages: []\n");
  await writeFile(join(root, "AGENTS.md"), "synthetic instructions\n");
  await writeFile(join(root, "product-identity.json"), '{"id":"synthetic"}\n');
  return { root, writer };
}
