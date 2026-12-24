import { input } from "@get-modular/assembly";
import type { DocumentCapabilities } from "@starter/document-gm-contracts";
import { borrowedStoreDeclaration } from "./host-store.declaration.js";

export const borrowedStoreInput = input<DocumentCapabilities>()(borrowedStoreDeclaration);
