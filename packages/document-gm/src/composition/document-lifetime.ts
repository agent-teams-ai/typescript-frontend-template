import { createScope } from "@get-modular/resources";

export class DocumentSessionClosedError extends Error {
  readonly code = "document.session.closed";

  constructor() {
    super("The document session is closing or closed.");
    this.name = "DocumentSessionClosedError";
  }
}

/**
 * Static, resource-free Document only. Signal-bound listeners detach on abort;
 * disposer-only subscriptions are not supported by this Host. Do not add
 * resource-owning modules until their unsubscribe/drain/release order is qualified.
 * Live generations transfer their lifetime responsibility to LMU.
 */
export function createDocumentLifetime() {
  const scope = createScope({ name: "document-host" });
  let closing = false;
  let activeCalls = 0;
  let drained: (() => void) | undefined;
  let closePromise: Promise<void> | undefined;

  const invoke = async <Result>(call: () => Promise<Result>): Promise<Result> => {
    if (closing) {
      throw new DocumentSessionClosedError();
    }
    activeCalls++;
    try {
      return await call();
    } finally {
      activeCalls--;
      if (activeCalls === 0) {
        drained?.();
      }
    }
  };
  const registerDrain = () => {
    scope.resources.use(
      {
        async [Symbol.asyncDispose]() {
          if (activeCalls > 0) {
            await new Promise<void>((resolve) => {
              drained = resolve;
            });
          }
        },
      },
      "document-calls",
    );
  };
  const release = async () => {
    const report = await scope.control.close();
    if (!report.complete) {
      throw new Error("Document cleanup did not complete.", { cause: report });
    }
  };
  const close = () => {
    closing = true;
    if (closePromise === undefined) {
      const pending = Promise.withResolvers<void>();
      closePromise = pending.promise;
      void release().then(
        () => {
          pending.resolve();
          return null;
        },
        (error: unknown) => {
          closePromise = undefined;
          pending.reject(error);
          return null;
        },
      );
    }
    return closePromise;
  };
  return { resources: scope.resources, invoke, registerDrain, close };
}
