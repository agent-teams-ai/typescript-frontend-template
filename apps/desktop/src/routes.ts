import path from "node:path";

export type Route = { kind: "asset"; relativePath: string; fallback: boolean } | { kind: "reject" };

export function isLocalUrl(input: string): boolean {
  try {
    const url = new URL(input);
    return (
      url.protocol === "app:" &&
      url.hostname === "local" &&
      !url.port &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function resolveRoute(input: string, documentRequest: boolean): Route {
  if (!isLocalUrl(input)) {
    return { kind: "reject" };
  }
  try {
    const pathname = decodeURIComponent(new URL(input).pathname);
    if (
      pathname.includes("\\") ||
      pathname.includes("\0") ||
      pathname.split("/").some((part) => part === ".." || part === ".")
    ) {
      return { kind: "reject" };
    }
    const relativePath = pathname.replace(/^\/+/, "") || "index.html";
    return {
      kind: "asset",
      relativePath,
      fallback: documentRequest && !path.posix.extname(relativePath),
    };
  } catch {
    return { kind: "reject" };
  }
}
