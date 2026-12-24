import { group } from "@get-modular/assembly";
import { documentEntry } from "./document.module.js";

export const documentGroup = group("document", [
  // Storage is supplied by the Host input, outside this feature's module list.
  documentEntry,
]);
