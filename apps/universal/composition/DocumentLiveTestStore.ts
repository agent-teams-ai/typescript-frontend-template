import type { DocumentStore } from "@starter/document-contracts";

type HeldRead = {
  readonly entered: PromiseWithResolvers<void>;
  readonly resume: PromiseWithResolvers<void>;
  taken: boolean;
};
/** TEST-only adapter captures an actual memory-store read before deliberately delaying it. */
export function createDocumentLiveTestStore(storage: DocumentStore) {
  let held: HeldRead | undefined;
  const store: DocumentStore = {
    ...storage,
    load: async () => {
      const selected = held;
      if (selected === undefined || selected.taken) {
        return await storage.load();
      }
      selected.taken = true;
      try {
        const result = await storage.load();
        selected.entered.resolve();
        await selected.resume.promise;
        return result;
      } catch (error) {
        selected.entered.reject(error);
        throw error;
      } finally {
        held = undefined;
      }
    },
  };
  function holdNextRead() {
    if (held !== undefined) {
      throw new Error("A TEST read is already held.");
    }
    const selected: HeldRead = {
      entered: Promise.withResolvers<void>(),
      resume: Promise.withResolvers<void>(),
      taken: false,
    };
    held = selected;
    return Object.freeze({
      entered: selected.entered.promise,
      release: () => {
        selected.resume.resolve();
      },
    });
  }
  return { store, holdNextRead };
}
