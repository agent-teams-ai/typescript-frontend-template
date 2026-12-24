import { createHash } from "node:crypto";

function styleHash(text: string): string {
  return `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
}

/** Empty style elements stay harmless: only already trusted scripts can fill them through CSSOM. */
const emptyStyle = styleHash("");

/** Allows exactly the inline styles of the packaged page. Any other style text is refused. */
export function contentSecurityPolicy(html = ""): string {
  const inlineStyles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gu)].map((match) =>
    styleHash(match[1] ?? ""),
  );
  return [
    "default-src 'self'",
    "script-src 'self'",
    `style-src ${["'self'", emptyStyle, ...inlineStyles].join(" ")}`,
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-src 'none'",
    "form-action 'none'",
  ].join("; ");
}
