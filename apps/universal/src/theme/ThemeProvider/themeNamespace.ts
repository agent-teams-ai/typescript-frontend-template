import { productIdentity } from "../../productIdentity.ts";

/** One product and channel own the document styles and theme preference. */
export const themeNamespace = `${productIdentity.id}-${productIdentity.channel}`;
