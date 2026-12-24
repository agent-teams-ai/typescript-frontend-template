import { isBuiltin, registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (isBuiltin(specifier) || specifier.startsWith("@get-modular/")) {
      throw new Error(
        `The portable consumer attempted an undeclared runtime capability: ${specifier}`,
      );
    }
    return nextResolve(specifier, context);
  },
});
