type NextRevision =
  | { readonly status: "next"; readonly revision: number }
  | { readonly status: "conflict"; readonly actualRevision: number }
  | { readonly status: "unavailable" };

/** Decide the next safe revision inside the adapter's consistency boundary. */
export function nextRevision(actualRevision: number, expectedRevision: number): NextRevision {
  if (actualRevision !== expectedRevision) {
    return { status: "conflict", actualRevision };
  }
  if (actualRevision === Number.MAX_SAFE_INTEGER) {
    return { status: "unavailable" };
  }
  return { status: "next", revision: actualRevision + 1 };
}
