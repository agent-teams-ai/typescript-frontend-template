import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runNative } from "../../scripts/command.ts";
import {
  desktopRoot,
  desktopPackageDirectory,
  resolvePackageOutput,
} from "../../scripts/desktop/packaged-app.ts";
import { desktopPackageName, readProductIdentity } from "../../scripts/desktop/product-identity.ts";

export interface DesktopTarget {
  readonly executablePath: string;
  readonly args: string[];
  readonly chromiumSandbox: true;
}

/** The electron package records its platform binary here after install-electron. */
async function developmentTarget(): Promise<DesktopTarget> {
  const distribution = new URL("../../apps/desktop/node_modules/electron/", import.meta.url);
  const binary = await readFile(new URL("path.txt", distribution), "utf8");
  return {
    executablePath: fileURLToPath(new URL(`dist/${binary}`, distribution)),
    args: [desktopRoot],
    chromiumSandbox: true,
  };
}

/** Follows the packager's directory layout for the current system. */
async function packagedTarget(output: string): Promise<DesktopTarget> {
  const identity = await readProductIdentity();
  const productName = desktopPackageName(identity);
  const directory = desktopPackageDirectory(output, identity);
  if (process.platform === "darwin") {
    const info = join(directory, `${productName}.app`, "Contents/Info.plist");
    const result = await runNative("/usr/bin/plutil", [
      "-extract",
      "CFBundleDisplayName",
      "raw",
      "-n",
      info,
    ]);
    assert.equal(result.stdout, identity.name, "the packaged display name matches the product");
  }
  const executable = {
    darwin: join(`${productName}.app`, "Contents", "MacOS", productName),
    win32: `${productName}.exe`,
  };
  const relativePath =
    process.platform === "darwin" || process.platform === "win32"
      ? executable[process.platform]
      : productName;
  return { executablePath: join(directory, relativePath), args: [], chromiumSandbox: true };
}

/** Without a directory this is the development host, otherwise the application packaged there. */
export async function selectDesktopTarget(output?: string): Promise<DesktopTarget> {
  return output === undefined
    ? developmentTarget()
    : packagedTarget(await resolvePackageOutput(output));
}

/** Resource location produced by Electron Packager on the selected platform. */
export function packagedDesktopResourceDirectory(
  directory: string,
  productName: string,
  platform: NodeJS.Platform,
): string {
  return platform === "darwin"
    ? join(directory, `${productName}.app`, "Contents", "Resources", "desktop")
    : join(directory, "resources", "desktop");
}

/** Resolve the packaged output through the same identity and destination rules as the executable. */
export async function resolvePackagedDesktopResource(output: string): Promise<string> {
  const identity = await readProductIdentity();
  const directory = desktopPackageDirectory(await resolvePackageOutput(output), identity);
  return packagedDesktopResourceDirectory(
    directory,
    desktopPackageName(identity),
    process.platform,
  );
}
