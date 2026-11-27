/**
 * "Lluvia en ventana": the pure parts of rain on the east window glass, after the technique in
 * halloween.dev (see the README): drops are baked once into small tileable textures that encode a
 * per-pixel normal (RG), a coverage mask (B) and a per-drop phase (A); a shader on the window plane
 * uses the normals to offset its lookup into an out-of-focus night exterior (refraction).
 */
export interface Bokeh {
  /** center in the unit square, y down (canvas) */
  x: number;
  y: number;
  r: number;
  alpha: number;
  warm: boolean;
}

export interface Drop {
  /** center in the unit square (texture space, y up), tiling */
  x: number;
  y: number;
  /** horizontal and vertical radius, as fractions of the texture width/height */
  r: number;
  ry: number;
  /** 0..1, lets the shader fade drops in and out at different times */
  phase: number;
  /** wet streak left above a sliding drop, as a fraction of the texture height */
  trail?: number;
}

/** Small deterministic PRNG (mulberry32): the textures look the same on every load. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Out-of-focus city lights: soft discs, mostly at street level (lower half), warm and cool. */
export function bokehLayout(seed = 4, n = 38): Bokeh[] {
  const rng = seeded(seed);
  return Array.from({ length: n }, () => {
    const low = rng() < 0.75;
    return {
      x: rng(),
      y: low ? 0.5 + rng() * 0.5 : rng() * 0.5,
      r: 0.03 + rng() * 0.11,
      alpha: 0.18 + rng() * 0.5,
      warm: rng() < 0.62,
    };
  });
}

/** Static beads: many small round drops. */
export function beadLayout(seed = 1, n = 140): Drop[] {
  const rng = seeded(seed);
  return Array.from({ length: n }, () => {
    const r = 0.004 + Math.pow(rng(), 2) * 0.018;
    return { x: rng(), y: rng(), r, ry: r, phase: rng() };
  });
}

/** Sliding drops: a little taller than wide, each with a wet trail above it. */
export function sliderLayout(seed = 2, n = 14): Drop[] {
  const rng = seeded(seed);
  return Array.from({ length: n }, () => {
    const r = 0.012 + rng() * 0.012;
    return { x: rng(), y: rng(), r, ry: r * 1.35, phase: rng(), trail: 0.08 + rng() * 0.27 };
  });
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const enc = (v: number) => Math.round(128 + Math.max(-1, Math.min(1, v)) * 127);

/**
 * Bakes drops into an RGBA8 buffer (w*h*4, row 0 = bottom): RG = normal xy (0.5 = flat), B = mask,
 * A = phase. Drops tile across the edges; where they overlap the stronger mask wins.
 */
export function paintDrops(w: number, h: number, drops: Drop[]): Uint8Array {
  const buf = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    buf[i * 4] = 128;
    buf[i * 4 + 1] = 128;
  }
  const put = (px: number, py: number, nx: number, ny: number, mask: number, phase: number) => {
    const x = ((px % w) + w) % w;
    const y = ((py % h) + h) % h;
    const o = (y * w + x) * 4;
    const m = Math.round(mask * 255);
    if (m <= buf[o + 2]) return;
    buf[o] = enc(nx);
    buf[o + 1] = enc(ny);
    buf[o + 2] = m;
    buf[o + 3] = Math.round(phase * 255);
  };
  for (const d of drops) {
    const cx = d.x * w;
    const cy = d.y * h;
    const rx = Math.max(1, d.r * w);
    const ry = Math.max(1, d.ry * h);
    for (let py = Math.floor(cy - ry); py <= Math.ceil(cy + ry); py++) {
      for (let px = Math.floor(cx - rx); px <= Math.ceil(cx + rx); px++) {
        const ux = (px - cx) / rx;
        const uy = (py - cy) / ry;
        const dist = Math.hypot(ux, uy);
        if (dist >= 1) continue;
        put(px, py, ux, uy, 1 - smoothstep(0.8, 1, dist), d.phase);
      }
    }
    if (d.trail) {
      // thin wet streak above the drop: weaker towards the top, slightly wobbling
      const len = d.trail * h;
      const half = Math.max(1, rx * 0.35);
      for (let k = 0; k < len; k++) {
        const py = Math.round(cy + ry + k);
        const wob = Math.sin((k / h) * 40 + d.phase * 6) * rx * 0.15;
        const fade = 0.55 * (1 - k / len);
        for (let px = Math.floor(cx + wob - half); px <= Math.ceil(cx + wob + half); px++) {
          const ux = (px - cx - wob) / half;
          if (Math.abs(ux) >= 1) continue;
          put(px, py, ux * 0.5, 0, fade * (1 - ux * ux), d.phase);
        }
      }
    }
  }
  return buf;
}

type WallSide = "north" | "south" | "east" | "west";
type Vec3 = [number, number, number];

export interface WindowPlane {
  wall: WallSide;
  /** center in room coordinates, just past the inner wall face (inside the opening) */
  center: Vec3;
  width: number;
  height: number;
  /** unit normal pointing into the room (room coordinates) */
  inward: Vec3;
  /** 0..1 time/phase offset so windows do not animate in lockstep */
  phase: number;
}

/** One rain plane per `fill: "window"` opening (door glass strips excluded), facing into the room. */
export function windowPlanes(
  walls: Record<WallSide, { u0: number; u1: number; v0: number; v1: number; fill: string }[]>,
  room: { length: number; depth: number },
  inset = 0.02,
): WindowPlane[] {
  const { length: L, depth: D } = room;
  const at: Record<WallSide, (u: number, v: number) => { center: Vec3; inward: Vec3 }> = {
    north: (u, v) => ({ center: [u, -inset, v], inward: [0, 1, 0] }),
    south: (u, v) => ({ center: [u, D + inset, v], inward: [0, -1, 0] }),
    east: (u, v) => ({ center: [L + inset, u, v], inward: [-1, 0, 0] }),
    west: (u, v) => ({ center: [-inset, u, v], inward: [1, 0, 0] }),
  };
  const out: WindowPlane[] = [];
  for (const wall of Object.keys(walls) as WallSide[]) {
    for (const o of walls[wall]) {
      if (o.fill !== "window") continue;
      out.push({ wall, ...at[wall]((o.u0 + o.u1) / 2, (o.v0 + o.v1) / 2), width: o.u1 - o.u0, height: o.v1 - o.v0, phase: (out.length * 0.618 + 0.13) % 1 });
    }
  }
  return out;
}
