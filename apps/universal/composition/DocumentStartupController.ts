function explicitlyTrue(value: unknown): boolean {
  return value === true;
}

/** One owner retains uncertainty across component unmounts in this JS realm. */
export function createDocumentStartupController<T>(
  open: (choice: "create" | "open") => Promise<T>,
  isDefinitelyMissing: (error: unknown) => boolean = () => false,
) {
  let createBlocked = false;
  return {
    canCreate: () => !createBlocked,
    async open(choice: "create" | "open"): Promise<T> {
      if (choice === "create" && createBlocked) {
        throw new Error("Document creation requires recovery before another attempt.");
      }
      createBlocked = true;
      try {
        const session = await open(choice);
        createBlocked = false;
        return session;
      } catch (error) {
        if (choice === "open" && explicitlyTrue(isDefinitelyMissing(error))) {
          createBlocked = false;
        }
        throw error;
      }
    },
  };
}
