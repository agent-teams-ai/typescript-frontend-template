/** Build-time resolution policy; native and ordinary web retain the original entry. */
export function selectDocumentMetroModule(input: {
  readonly mode: "off" | "web-on";
  readonly platform: string | null;
  readonly origin: string;
  readonly moduleName: string;
  readonly layout: string;
  readonly selected: Readonly<Record<string, string>>;
  readonly readChannel: () => unknown;
}): string {
  const destination = Object.hasOwn(input.selected, input.moduleName)
    ? input.selected[input.moduleName]
    : undefined;
  if (
    input.mode === "web-on" &&
    input.platform === "web" &&
    input.origin === input.layout &&
    destination !== undefined
  ) {
    if (input.readChannel() !== "development") {
      throw new DocumentLiveChannelDisabledError();
    }
    return destination;
  }
  return input.moduleName;
}

export class DocumentLiveChannelDisabledError extends Error {
  readonly code: string = "DOCUMENT_LIVE_CHANNEL_DISABLED";
  constructor() {
    super(
      "Experimental Document live mode requires the development channel until durable recovery is qualified.",
    );
    this.name = "DocumentLiveChannelDisabledError";
  }
}
