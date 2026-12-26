import { assertReleaseIdentity, readProductIdentity } from "./product-identity.ts";

assertReleaseIdentity(await readProductIdentity());
console.log("PASS: product-owned release identity");
