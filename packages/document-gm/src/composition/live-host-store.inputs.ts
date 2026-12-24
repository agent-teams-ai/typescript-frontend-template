import { input } from "@get-modular/assembly";
import type { DocumentCapabilities } from "@starter/document-gm-contracts";
import { liveStoreDeclaration } from "./live-host-store.declaration.js";

export const liveStoreInput = input<DocumentCapabilities>()(liveStoreDeclaration);
