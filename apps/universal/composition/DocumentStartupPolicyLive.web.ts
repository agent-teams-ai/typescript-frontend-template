import { DocumentBrowserRefusal } from "./DocumentProductBrowser.web.ts";
import { DocumentBrowserHostStartError } from "./DocumentBrowserHost.web.ts";
import { productIdentity } from "../src/productIdentity";

/** Selected only in the explicit web live export. */
export const documentStartupPolicy: {
  readonly requiresDecision: boolean;
  readonly identityLabel: string;
  readonly isDefinitelyMissing: (error: unknown) => boolean;
} = Object.freeze({
  requiresDecision: true,
  identityLabel: `${productIdentity.id} / ${productIdentity.channel}`,
  isDefinitelyMissing: (error: unknown) =>
    error instanceof DocumentBrowserRefusal &&
    error.code === "domain-missing" &&
    error.cause instanceof DocumentBrowserHostStartError &&
    error.cause.reason === "domain-missing" &&
    error.cause.cleanup.complete,
});
