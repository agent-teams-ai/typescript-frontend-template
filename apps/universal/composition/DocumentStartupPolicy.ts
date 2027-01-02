/** Static mode is the default for web, desktop and native. */
export const documentStartupPolicy: {
  readonly requiresDecision: boolean;
  readonly identityLabel: string;
  readonly isDefinitelyMissing: (error: unknown) => boolean;
  readonly requestPersistence: () => Promise<boolean>;
} = Object.freeze({
  requiresDecision: false,
  identityLabel: "",
  isDefinitelyMissing: () => false,
  requestPersistence: async () => false,
});
