import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  desktopRoot,
  readDesktopManifest,
  resolvePackageOutput,
} from "../../scripts/desktop/packaged-app.ts";

export interface DesktopTarget {
  readonly executablePath: string;
  readonly args: string[];
}

/** The electron package records its platform binary here after install-electron. */
async function developmentTarget(): Promise<DesktopTarget> {
  const distribution = new URL("../../apps/desktop/node_modules/electron/", import.meta.url);
  const binary = await readFile(new URL("path.txt", distribution), "utf8");
  return {
    executablePath: fileURLToPath(new URL(`dist/${binary}`, distribution)),
    args: [desktopRoot],
  };
}

/** Follows the packager's directory layout for the current system. */
async function packagedTarget(output: string): Promise<DesktopTarget> {
  const { productName } = await readDesktopManifest();
  const directory = join(output, `${productName}-${process.platform}-${process.arch}`);
  const executable = {
    darwin: join(`${productName}.app`, "Contents", "MacOS", productName),
    win32: `${productName}.exe`,
  };
  const relativePath =
    process.platform === "darwin" || process.platform === "win32"
      ? executable[process.platform]
      : productName;
  return { executablePath: join(directory, relativePath), args: [] };
}

/** Without a directory this is the development host, otherwise the application packaged there. */
export async function selectDesktopTarget(output: string | undefined): Promise<DesktopTarget> {
  return output === undefined
    ? developmentTarget()
    : packagedTarget(await resolvePackageOutput(output));
}
