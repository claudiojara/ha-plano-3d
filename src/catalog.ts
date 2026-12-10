/**
 * The card's own elements («catálogo»): furniture and lamp fixtures anyone can place by name
 * (`furniture: [{ element: sillon, at: [x, y], facing: S }]`, `lights: [{ fixture: lampara_barril }]`).
 * The definitions live in catalog/*.json (generated and edited there; see catalog/README.md) and are bundled.
 */
import type { ElementDef } from "./elements";
import muebles from "../catalog/muebles.json";
import lamparas from "../catalog/lamparas.json";

export const CATALOG: Readonly<Record<string, ElementDef>> = {
  ...(muebles as unknown as Record<string, ElementDef>),
  ...(lamparas as unknown as Record<string, ElementDef>),
};
