/**
 * `style:` the card's look. `normal` (default) is the lit room; `blueprint` («Plano técnico») draws it as a
 * technical drawing: a blue sheet with a fine grid, every surface a flat translucent blue with light edge lines,
 * the light sources a warm unlit colour, and the additive glows and pools on top so lit lamps read as warm spots;
 * `blueprint_night` is the blueprint only while the card is at night (Vista › Aspecto › Día/Noche), normal by day.
 * The YAML value is the default and each browser can override it in Vista › Aspecto, like Día/Noche.
 * `experimental_style: pixel` wins over it (the pixel pass has its own palette): the style is then normal.
 *
 * Pure logic (config, storage, which style is drawn, how each material is restyled); the scene side is in
 * blueprint-scene.ts.
 */

export type CardStyle = "normal" | "blueprint" | "blueprint_night";
/** what the scene draws */
export type DrawnStyle = "normal" | "blueprint";

export const STYLES: readonly CardStyle[] = ["normal", "blueprint", "blueprint_night"];
export const STYLE_KEY = "ha-plano-3d:estilo";

const isStyle = (v: unknown): v is CardStyle => typeof v === "string" && (STYLES as readonly string[]).includes(v);

/** `style` from the YAML: omitted is normal; anything unknown is an error (HA shows it as an error card). */
export function resolveStyle(v: unknown): CardStyle {
  if (v === undefined || v === null) return "normal";
  if (!isStyle(v)) throw new Error("`style` must be normal, blueprint (a technical drawing) or blueprint_night (the drawing only at night)");
  return v;
}

type Store = Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem">>;

/** This browser's choice, or the YAML's (`fallback`) when it has none or storage throws. */
export function loadStyle(fallback: CardStyle, storage: Store | null | undefined): CardStyle {
  try {
    const v = storage?.getItem(STYLE_KEY);
    return isStyle(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export function saveStyle(style: CardStyle, storage: Store | null | undefined) {
  try {
    storage?.setItem?.(STYLE_KEY, style);
  } catch {
    /* private mode: ignore */
  }
}

/**
 * The style the scene draws. `night`: the card's day/night (Auto/Día/Noche already applied); undefined while it
 * is not known yet (no states): `blueprint_night` waits as normal, so nothing is built for a daytime load.
 * `pixel` (experimental_style: pixel) wins: normal.
 */
export function drawnStyle(style: CardStyle, night: boolean | undefined, pixel: boolean): DrawnStyle {
  if (pixel) return "normal";
  if (style === "blueprint") return "blueprint";
  if (style === "blueprint_night" && night === true) return "blueprint";
  return "normal";
}

// ---------- palette (sRGB hex) ----------

export const BLUEPRINT = {
  /** the sheet behind the room */
  background: 0x173a6e,
  /** grid: a line every 25 cm, a stronger one every metre (aligned with the room's corner) */
  gridMinor: 0x234e8c,
  gridMajor: 0x3a64a8,
  /** surfaces: flat translucent blue */
  fill: 0x24508f,
  fillOpacity: 0.55,
  glassOpacity: 0.15,
  /** edge lines */
  edge: 0xe8f1ff,
  edgeOpacity: 0.9,
  /** crease angle (degrees) from which an edge between two faces is drawn */
  edgeAngle: 20,
  /** a lit light source: warm white, tinted towards the lamp's own colour */
  warm: 0xfff2c4,
  warmTint: 0.4,
} as const;

/** an addressable LED darker than this (linear, brightest channel) is off: drawn in the sheet's blue */
export const LED_OFF = 0.02;

/**
 * An addressable strip's LED in the blueprint (linear 0..1): a lit one keeps its own colour (an effect still
 * plays), a dark one becomes the sheet's fill so the strip reads as part of the drawing, not a black bar.
 */
export function ledColor(c: RGB, fill: RGB): RGB {
  return Math.max(c[0], c[1], c[2]) < LED_OFF ? [fill[0], fill[1], fill[2]] : [c[0], c[1], c[2]];
}

// ---------- how each material is restyled ----------

/**
 * keep: drawn as it is (glows, pools, decals, the TV picture, LEDs, hit targets, outlines…);
 * hide: not drawn (contact shadows); surface: flat blue with edges; glass: almost clear blue with edges;
 * light: a light source, blue when off and warm when lit (`warmth` 0..1).
 */
export type Role = "keep" | "hide" | "surface" | "glass" | "light";

export interface MaterialFacts {
  /** the material's type: MeshStandardMaterial, MeshLambertMaterial, MeshBasicMaterial… */
  type: string;
  /** an explicit role set where the material is built (userData.blueprint) */
  tag?: unknown;
  visible: boolean;
  colorWrite: boolean;
  additive: boolean;
  /** onBeforeCompile patched (the printer's reveal): restyling would lose the effect */
  custom: boolean;
  transparent: boolean;
  opacity: number;
  /** max emissive channel × emissiveIntensity (0 for unlit materials) */
  emissive: number;
}

const LIT = new Set(["MeshStandardMaterial", "MeshPhysicalMaterial", "MeshLambertMaterial", "MeshPhongMaterial", "MeshToonMaterial"]);
/** below this an emissive is a body's own faint self-light (devices use 0.12 × their colour), not a light source */
const SOURCE_FROM = 0.18;
const SOURCE_FULL = 0.5;

/** A material's role in the blueprint. Only lit materials are restyled; everything unlit keeps its look. */
export function roleOf(m: MaterialFacts): Role {
  if (m.tag === "hide") return "hide";
  if (!m.visible || !m.colorWrite || m.tag === "keep") return "keep";
  if (m.additive || m.custom || !LIT.has(m.type)) return "keep";
  if (m.tag === "glass") return "glass";
  if (m.tag === "light") return m.emissive > 0.01 ? "light" : "surface";
  return m.emissive >= SOURCE_FROM ? "light" : "surface";
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** How warm a lit source is drawn (0 blue … 1 fully warm): any lit lamp shade reads warm, brighter ones more. */
export function warmth(emissive: number, tagged: boolean): number {
  if (tagged) return emissive > 0.01 ? 0.75 + 0.25 * clamp01(emissive / SOURCE_FULL) : 0;
  return clamp01((emissive - SOURCE_FROM) / (SOURCE_FULL - SOURCE_FROM));
}

export type RGB = [number, number, number];

/**
 * The colour of a lit source (linear 0..1 components): warm white tinted towards the light's own hue (its
 * emissive, normalised to full brightness), mixed with the blue fill by `warmth`.
 */
export function sourceColor(fill: RGB, warm: RGB, emissive: RGB, w: number, tint = BLUEPRINT.warmTint): RGB {
  const peak = Math.max(...emissive);
  const hue: RGB = peak > 0 ? [emissive[0] / peak, emissive[1] / peak, emissive[2] / peak] : warm;
  const lit = warm.map((c, i) => c + (hue[i]! - c) * tint) as RGB;
  return fill.map((c, i) => c + (lit[i]! - c) * w) as RGB;
}

export interface Look {
  /** fill opacity (1 = opaque) */
  fill: number;
  /** edge line opacity (0 = no edges drawn) */
  edge: number;
}

/**
 * Fill and edge opacity for a role, following the original's own opacity (curtains, water, and the wall
 * cutaway, which fades the original materials).
 */
export function lookOf(role: Role, transparent: boolean, opacity: number, w = 0): Look {
  const o = transparent ? clamp01(opacity) : 1;
  switch (role) {
    case "surface":
      return { fill: BLUEPRINT.fillOpacity * o, edge: BLUEPRINT.edgeOpacity * o };
    case "glass":
      // glass is ~0.55 opaque in the room: its edges are full at that and fade with it
      return { fill: BLUEPRINT.glassOpacity * clamp01(o / 0.55), edge: BLUEPRINT.edgeOpacity * clamp01(o / 0.55) };
    case "light":
      return { fill: (BLUEPRINT.fillOpacity + (1 - BLUEPRINT.fillOpacity) * w) * o, edge: BLUEPRINT.edgeOpacity * (1 - w) * o };
    default:
      return { fill: o, edge: 0 };
  }
}

/** Grid line offsets (metres) along one axis: every `step` within ±`half`, aligned so that `origin` is on a line. */
export function gridOffsets(half: number, step: number, origin: number): number[] {
  const out: number[] = [];
  const first = origin - Math.floor((origin + half) / step) * step;
  for (let x = first; x <= half + 1e-9; x += step) out.push(Math.round(x * 1e6) / 1e6);
  return out;
}

/** Whether an offset is on a major (every `every` metres) line of a grid aligned to `origin`. */
export const isMajor = (x: number, origin: number, every = 1) => Math.abs(((x - origin) / every) - Math.round((x - origin) / every)) < 1e-6;
