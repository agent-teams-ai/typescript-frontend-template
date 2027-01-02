import { DocumentBrowserRefusal } from "./DocumentProductBrowser.web.ts";
import { DocumentBrowserHostStartError } from "./DocumentBrowserHost.web.ts";
import { productIdentity } from "../src/productIdentity";
import { documentIdentity } from "@starter/document-gm-contracts";

function journalLabel(id: string, channel: string, namespace: string | null): string {
  return namespace === null ? `${id} / ${channel}` : `${id} / ${channel} / ${namespace}`;
}

/** Selected only in the explicit web live export. */
export const documentStartupPolicy: {
  readonly requiresDecision: boolean;
  readonly identityLabel: string;
  readonly isDefinitelyMissing: (error: unknown) => boolean;
  readonly requestPersistence: () => Promise<boolean>;
} = Object.freeze({
  requiresDecision: true,
  identityLabel: journalLabel(
    productIdentity.id,
    productIdentity.channel,
    documentIdentity.journalId,
  ),
  requestPersistence: async () => {
    if (typeof navigator === "undefined" || typeof navigator.storage.persist !== "function") {
      return false;
    }
    return await navigator.storage.persist();
  },
  isDefinitelyMissing: (error: unknown) =>
    error instanceof DocumentBrowserRefusal &&
    error.code === "domain-missing" &&
    error.cause instanceof DocumentBrowserHostStartError &&
    error.cause.reason === "domain-missing" &&
    error.cause.cleanup.complete,
});
