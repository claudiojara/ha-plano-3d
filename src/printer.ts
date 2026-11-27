/**
 * "Impresora": the 3D printer in the scene prints a chibi figure (display only, nothing is sent to HA).
 * Pure parts: print timing, the bed-slinger motion (toolhead on X, bed on Y, gantry on Z) and the five
 * figures as lists of primitives (Tinnik3D's Chucky, Leatherface, Michael Myers, Freddy and Jason,
 * as low-poly chibi stand-ins: silhouette, color blocking and one or two signature props).
 */
export const PRINT_SECONDS = 50;
/** Visible layer step (exaggerated so the stepping and banding read at room scale). */
export const LAYER = 0.0015;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Triangle wave in [-1, 1]. */
const tri = (x: number) => 4 * Math.abs(x - Math.floor(x) - 0.5) - 1;

/** Printed height (m) after `t` seconds: whole layers, bottom-up; the full height once done. */
export function revealHeight(t: number, height: number): number {
  const p = clamp01(t / PRINT_SECONDS);
  if (p >= 1) return height;
  return Math.floor((p * height) / LAYER) * LAYER;
}

export interface PrintMotion {
  printing: boolean;
  /** toolhead offset along the X beam from the figure center (m) */
  headX: number;
  /** bed offset along Y from its center (m) */
  bedY: number;
  /** nozzle height above the bed (m): rides on the current layer */
  nozzleZ: number;
}

/** Bed slinger motion: the head sweeps X, the bed slides Y (different rates), Z follows the layer; parks when done. */
export function motionAt(t: number, height: number): PrintMotion {
  if (t >= PRINT_SECONDS) return { printing: false, headX: 0.1, bedY: 0.08, nozzleZ: height + 0.02 };
  return { printing: true, headX: 0.035 * tri(t * 0.9), bedY: 0.035 * tri(t * 0.37 + 0.25), nozzleZ: revealHeight(t, height) };
}

// ---------- figures ----------

export interface Part {
  shape: "box" | "sphere" | "cyl" | "cone";
  /** box: [w, h, d]; sphere: radii [x, y, z]; cyl: [rTop, h, rBottom]; cone: [r, h, r] */
  size: [number, number, number];
  pos: [number, number, number];
  rot?: [number, number, number];
  color: number;
  /** unlit, self-coloured (screens, glowing bits) */
  glow?: boolean;
}

export interface Figure {
  id: string;
  name: string;
}

export const FIGURES: Figure[] = [
  { id: "chucky", name: "Chucky" },
  { id: "leatherface", name: "Leatherface" },
  { id: "myers", name: "Michael Myers" },
  { id: "freddy", name: "Freddy" },
  { id: "jason", name: "Jason" },
];

const SKIN = 0xf0c9a5;
const SILVER = 0xb9bec4;
const BLOOD = 0xa3121c;

const box = (size: Part["size"], pos: Part["pos"], color: number, rot?: Part["rot"]): Part => ({ shape: "box", size, pos, color, ...(rot ? { rot } : {}) });
const sph = (size: Part["size"], pos: Part["pos"], color: number, rot?: Part["rot"]): Part => ({ shape: "sphere", size, pos, color, ...(rot ? { rot } : {}) });
const cyl = (size: Part["size"], pos: Part["pos"], color: number, rot?: Part["rot"]): Part => ({ shape: "cyl", size, pos, color, ...(rot ? { rot } : {}) });
const cone = (r: number, h: number, pos: Part["pos"], color: number, rot?: Part["rot"]): Part => ({ shape: "cone", size: [r, h, r], pos, color, ...(rot ? { rot } : {}) });

interface Outfit {
  head: number;
  torso: number[]; // bottom-up bands (stripes)
  sleeves: number[]; // shoulder-down bands
  pants: number;
  shoes: number;
  sole?: number;
  hands?: number;
}

/** Chibi body (~15 cm): big head (r 3.2 cm), short torso and legs; y up, z towards the viewer. */
function chibi(o: Outfit): Part[] {
  const p: Part[] = [];
  for (const s of [-1, 1]) {
    p.push(box([0.024, 0.012, 0.034], [s * 0.014, 0.008, 0.004], o.shoes));
    if (o.sole) p.push(box([0.026, 0.004, 0.036], [s * 0.014, 0.002, 0.004], o.sole));
    p.push(cyl([0.009, 0.03, 0.01], [s * 0.012, 0.029, 0], o.pants));
  }
  const tH = 0.045 / o.torso.length;
  o.torso.forEach((c, i) => p.push(cyl([0.019 + 0.002 * (1 - i / o.torso.length) - 0.002, tH, 0.021 - 0.002 * (i / o.torso.length)], [0, 0.044 + tH * (i + 0.5), 0], c)));
  const aH = 0.032 / o.sleeves.length;
  for (const s of [-1, 1]) {
    o.sleeves.forEach((c, i) => p.push(cyl([0.0065, aH, 0.006], [s * (0.026 + 0.004 * (i / o.sleeves.length)), 0.08 - aH * (i + 0.5), 0], c, [0, 0, s * 0.25])));
    p.push(sph([0.0065, 0.0065, 0.0065], [s * 0.031, 0.054, 0.002], o.hands ?? SKIN));
  }
  p.push(sph([0.032, 0.031, 0.03], [0, 0.118, 0], o.head));
  return p;
}

function chucky(): Part[] {
  const RED = 0xc23a3a;
  const GREEN = 0x2f8a3e;
  const WHITE = 0xf1eee6;
  const DENIM = 0x34557e;
  return [
    ...chibi({ head: SKIN, torso: [DENIM, DENIM, WHITE], sleeves: [RED, WHITE, GREEN, RED], pants: DENIM, shoes: RED, sole: WHITE }),
    // overalls bib and straps
    box([0.03, 0.022, 0.006], [0, 0.074, 0.018], DENIM),
    // messy orange hair: a cap over the top and back with tufts
    sph([0.035, 0.022, 0.033], [0, 0.132, -0.004], 0xc8562a),
    ...[-0.022, 0, 0.022].map((x) => cone(0.008, 0.016, [x, 0.148, -0.004], 0xc8562a, [0.3, 0, -x * 12])),
    // knife in the right hand
    box([0.004, 0.036, 0.009], [-0.031, 0.075, 0.006], SILVER),
    box([0.005, 0.014, 0.007], [-0.031, 0.05, 0.004], 0x1d1d1f),
  ];
}

function leatherface(): Part[] {
  const SHIRT = 0xf2ece0;
  const APRON = 0xd9c2a0;
  const ORANGE = 0xe0782a;
  return [
    ...chibi({ head: 0xe8d2b0, torso: [SHIRT], sleeves: [SHIRT], pants: 0x2a2a2c, shoes: 0x5a3422 }),
    // apron over torso and thighs, with red stains; dark tie
    box([0.036, 0.05, 0.004], [0, 0.058, 0.021], APRON),
    box([0.012, 0.01, 0.002], [0.006, 0.045, 0.024], BLOOD),
    box([0.005, 0.016, 0.002], [0, 0.082, 0.024], 0x151517),
    // messy black hair: spikes all around the top
    ...[-0.026, -0.013, 0, 0.013, 0.026].flatMap((x, i) => [cone(0.008, 0.02, [x, 0.143, -0.008], 0x151517, [-0.3, 0, -x * 14]), cone(0.007, 0.016, [x * 0.8, 0.135, -0.022], 0x151517, [-1.1 + i * 0.05, 0, 0])]),
    // chainsaw held in front: orange body, grey bar with red
    box([0.026, 0.018, 0.02], [0.004, 0.058, 0.032], ORANGE),
    box([0.06, 0.006, 0.012], [0.046, 0.06, 0.034], 0x8b9096, [0, 0, 0.25]),
    box([0.05, 0.002, 0.013], [0.046, 0.06, 0.034], BLOOD, [0, 0, 0.25]),
  ];
}

function myers(): Part[] {
  const NAVY = 0x1f2a3a;
  return [
    ...chibi({ head: 0xf2efe8, torso: [NAVY], sleeves: [NAVY], pants: NAVY, shoes: 0x161616 }),
    // dark auburn hair, swept back over the top
    sph([0.033, 0.02, 0.031], [0, 0.135, -0.008], 0x5a2a22),
    // collar
    box([0.03, 0.006, 0.026], [0, 0.088, 0.002], NAVY),
    // kitchen knife hanging from the right hand, with a red drip
    box([0.004, 0.04, 0.011], [-0.031, 0.03, 0.006], SILVER),
    box([0.0045, 0.012, 0.004], [-0.031, 0.022, 0.011], BLOOD),
    box([0.005, 0.012, 0.007], [-0.031, 0.054, 0.004], 0x1d1d1f),
  ];
}

function freddy(): Part[] {
  const RED = 0xa82a2a;
  const GREEN = 0x2f5a3a;
  const HAT = 0x8a5a32;
  const GOLD = 0xc9a24a;
  return [
    ...chibi({ head: 0xd9a48a, torso: [RED, GREEN, RED, GREEN], sleeves: [RED, GREEN, RED], pants: 0x3a3d40, shoes: 0xb07a4a }),
    // fedora: wide brim + crown
    cyl([0.044, 0.004, 0.044], [0, 0.137, 0], HAT),
    cyl([0.024, 0.024, 0.028], [0, 0.15, 0], HAT),
    // claw glove on the right hand: gold glove, four long blades
    box([0.016, 0.012, 0.012], [-0.033, 0.054, 0.004], GOLD),
    ...[-0.0045, -0.0015, 0.0015, 0.0045].map((dz) => box([0.002, 0.032, 0.002], [-0.04, 0.038, 0.004 + dz], SILVER, [0, 0, -0.35])),
  ];
}

function jason(): Part[] {
  const JACKET = 0x1e1f22;
  const SHIRT = 0xcdb68a;
  return [
    ...chibi({ head: 0xeee8dc, torso: [JACKET], sleeves: [JACKET], pants: 0x23304a, shoes: 0xb07a4a }),
    // beige torn shirt showing through the open jacket
    box([0.014, 0.04, 0.004], [0, 0.064, 0.02], SHIRT),
    // hockey mask chevrons: red marks on the forehead and cheeks
    box([0.014, 0.004, 0.003], [0, 0.132, 0.029], 0xc8202a, [0, 0, 0]),
    box([0.012, 0.003, 0.003], [-0.014, 0.114, 0.027], 0xc8202a, [0, 0, 0.6]),
    box([0.012, 0.003, 0.003], [0.014, 0.114, 0.027], 0xc8202a, [0, 0, -0.6]),
    // machete over the right shoulder: long blade, brown handle
    box([0.006, 0.07, 0.012], [-0.022, 0.118, -0.03], SILVER, [0.9, 0, 0.3]),
    box([0.007, 0.018, 0.008], [-0.03, 0.085, -0.002], 0x5a3a24, [0.9, 0, 0.3]),
  ];
}

const BUILD: Record<string, () => Part[]> = { chucky, leatherface, myers, freddy, jason };

export function figureParts(id: string): Part[] {
  return (BUILD[id] ?? chucky)();
}

/** Triangle budget estimate for the segment counts used by the scene builder. */
export const SEG = { sphere: [12, 8] as const, cyl: 10, cone: 7 };
export function figureTriangles(parts: Part[]): number {
  return parts.reduce((n, p) => n + (p.shape === "box" ? 12 : p.shape === "sphere" ? 2 * SEG.sphere[0] * (SEG.sphere[1] - 1) : p.shape === "cyl" ? 4 * SEG.cyl : 3 * SEG.cone), 0);
}

/** Conservative axis-aligned bounds (rotated parts use their bounding sphere). */
export function partBounds(parts: Part[]): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const [a, b, c] = p.size;
    let half: [number, number, number] =
      p.shape === "box" ? [a / 2, b / 2, c / 2] : p.shape === "sphere" ? [a, b, c] : [Math.max(a, c), b / 2, Math.max(a, c)];
    if (p.rot && p.rot.some((r) => r !== 0)) {
      const r = Math.hypot(...half);
      half = [r, r, r];
    }
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p.pos[i] - half[i]);
      max[i] = Math.max(max[i], p.pos[i] + half[i]);
    }
  }
  return { min, max };
}
