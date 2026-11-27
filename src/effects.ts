/**
 * Client-side simulations of addressable-LED effects (WLED names and ESPHome built-ins).
 * Used when the real per-LED stream (WLED live view) is not reachable, e.g. HA loaded over https.
 * Every frame function is a pure function of (time, seed, params): no internal state, deterministic.
 * Output: Float32Array of n*3 values in 0..1 (pixel 0 = start of the strip; for the bar, the floor end).
 */
import type { Rgb } from "./types";
import { wledPaletteColor } from "./wled-palettes";

export interface FxInput {
  n: number;
  /** seconds */
  t: number;
  /** WLED speed / intensity, 0..255 */
  speed: number;
  intensity: number;
  /** primary, secondary, tertiary colors (0..255) */
  colors: [Rgb, Rgb, Rgb];
  palette?: string;
  seed?: number;
}

type V3 = [number, number, number];
type Fn = (p: FxInput, out: Float32Array) => void;

// ---------- helpers ----------

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const frac = (v: number) => v - Math.floor(v);
const n01 = (c: Rgb): V3 => [c[0] / 255, c[1] / 255, c[2] / 255];
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

function put(out: Float32Array, i: number, c: V3) {
  out[i * 3] = clamp01(c[0]);
  out[i * 3 + 1] = clamp01(c[1]);
  out[i * 3 + 2] = clamp01(c[2]);
}

function fill(out: Float32Array, n: number, c: V3) {
  for (let i = 0; i < n; i++) put(out, i, c);
}

/** Integer hash -> [0, 1). */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (b | 0) ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul(h ^ (c | 0) ^ (h >>> 16), 0x27d4eb2f);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Smooth 1D value noise in 0..1. */
function vnoise(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const s = f * f * (3 - 2 * f);
  return hash(i, seed) * (1 - s) + hash(i + 1, seed) * s;
}

export function hsv(h: number, s = 1, v = 1): V3 {
  const k = (m: number) => (m + h * 6) % 6;
  const f = (m: number) => v - v * s * Math.max(0, Math.min(k(m), 4 - k(m), 1));
  return [f(5), f(3), f(1)];
}

/** WLED-like speed -> rate (cycles per second). */
const rate = (sx: number, lo = 0.15, hi = 2.5) => lo + (sx / 255) * (hi - lo);

// ---------- palettes ----------

/** FastLED HeatColors: the default palette of Fire 2012 (not a selectable WLED palette). */
const HEAT: [number, V3][] = [[0, [0, 0, 0]], [80 / 255, [160 / 255, 0, 0]], [140 / 255, [1, 80 / 255, 0]], [200 / 255, [1, 200 / 255, 0]], [1, [1, 1, 220 / 255]]];

function heat(t: number): V3 {
  for (let k = 1; k < HEAT.length; k++) if (t <= HEAT[k][0]) return mix(HEAT[k - 1][1], HEAT[k][1], (t - HEAT[k - 1][0]) / (HEAT[k][0] - HEAT[k - 1][0]));
  return HEAT[HEAT.length - 1][1];
}

/** Color at position x (0..1, wraps) of a WLED palette name (real WLED data). Default, * Random Cycle and unknown names: a rainbow. */
export function paletteColor(name: string | undefined, colors: [Rgb, Rgb, Rgb], x: number): V3 {
  const t = frac(x);
  if ((name ?? "").toLowerCase().trim() === "heat") return heat(t);
  return wledPaletteColor(name, colors, t) ?? hsv(t);
}

/** Palette color at x, where "Default" means color mcol (WLED color_from_palette with palette 0). */
const palOr = (p: FxInput, x: number, mcol: 0 | 2): V3 =>
  (p.palette ?? "default").toLowerCase() === "default" ? n01(p.colors[mcol]) : paletteColor(p.palette, p.colors, x);
/** Palette lookup where "Default" means the primary color (meteor, twinkle, chase... in WLED). */
const palOrC1 = (p: FxInput, x: number) => palOr(p, x, 0);

// ---------- effects ----------

const seedOf = (p: FxInput) => p.seed ?? 1;

const blink: Fn = (p, out) => {
  const period = 0.1 + ((255 - p.speed) / 255) * 1.5;
  const on = frac(p.t / period) < 0.1 + (p.intensity / 255) * 0.8;
  fill(out, p.n, n01(on ? p.colors[0] : p.colors[1]));
};

const blinkRainbow: Fn = (p, out) => {
  const period = 0.1 + ((255 - p.speed) / 255) * 1.5;
  const k = p.t / period;
  fill(out, p.n, frac(k) < 0.5 ? hsv(frac(Math.floor(k) * 0.13)) : n01(p.colors[1]));
};

const strobe: Fn = (p, out) => {
  const period = 0.06 + ((255 - p.speed) / 255) * 1.2;
  fill(out, p.n, n01(frac(p.t / period) < 0.2 ? p.colors[0] : p.colors[1]));
};

const strobeRainbow: Fn = (p, out) => {
  const period = 0.06 + ((255 - p.speed) / 255) * 1.2;
  const k = p.t / period;
  fill(out, p.n, frac(k) < 0.2 ? hsv(frac(Math.floor(k) * 0.07)) : n01(p.colors[1]));
};

const strobeMega: Fn = (p, out) => {
  const period = 0.5 + ((255 - p.speed) / 255) * 2;
  const k = frac(p.t / period);
  const flashes = 1 + Math.floor((p.intensity / 255) * 6);
  const on = k < 0.5 && frac(k * 2 * flashes) < 0.4;
  fill(out, p.n, n01(on ? p.colors[0] : p.colors[1]));
};

const breathe: Fn = (p, out) => {
  const period = 1 + ((255 - p.speed) / 255) * 5;
  const lvl = 0.12 + 0.88 * (0.5 - 0.5 * Math.cos((2 * Math.PI * p.t) / period));
  fill(out, p.n, scale(n01(p.colors[0]), lvl));
};

const heartbeat: Fn = (p, out) => {
  const period = 0.6 + ((255 - p.speed) / 255) * 1.4;
  const k = frac(p.t / period);
  const beat = Math.max(Math.exp(-k * 18), 0.7 * Math.exp(-Math.max(0, k - 0.25) * 18) * (k > 0.25 ? 1 : 0));
  fill(out, p.n, scale(n01(p.colors[0]), 0.08 + 0.92 * beat));
};

const fade: Fn = (p, out) => {
  const period = 1 + ((255 - p.speed) / 255) * 5;
  const k = Math.abs(frac(p.t / period) * 2 - 1);
  fill(out, p.n, mix(n01(p.colors[0]), n01(p.colors[1]), k));
};

/** WLED color_wipe: fill color 1 from the start, then color 2. */
const wipe: Fn = (p, out) => {
  const period = 0.75 + ((255 - p.speed) / 255) * 5;
  const k = frac(p.t / period) * 2;
  const a = n01(p.colors[0]);
  const b = n01(p.colors[1]);
  const lit = Math.floor(frac(k) * p.n);
  for (let i = 0; i < p.n; i++) put(out, i, k < 1 ? (i <= lit ? a : b) : i <= lit ? b : a);
};

const wipeRandom: Fn = (p, out) => {
  const period = 0.75 + ((255 - p.speed) / 255) * 5;
  const cyc = Math.floor(p.t / period);
  const lit = Math.floor(frac(p.t / period) * p.n);
  const now = hsv(hash(cyc, seedOf(p)));
  const prev = hsv(hash(cyc - 1, seedOf(p)));
  for (let i = 0; i < p.n; i++) put(out, i, i <= lit ? now : prev);
};

const sweep: Fn = (p, out) => {
  const period = 0.75 + ((255 - p.speed) / 255) * 5;
  const k = frac(p.t / period) * 2;
  const a = n01(p.colors[0]);
  const b = n01(p.colors[1]);
  const lit = Math.floor((k < 1 ? k : 2 - k) * p.n);
  for (let i = 0; i < p.n; i++) put(out, i, i <= lit ? a : b);
};

const randomColors: Fn = (p, out) => {
  const period = 0.6 + ((255 - p.speed) / 255) * 4;
  const cyc = Math.floor(p.t / period);
  const k = Math.min(1, frac(p.t / period) * 3);
  fill(out, p.n, mix(hsv(hash(cyc - 1, seedOf(p))), hsv(hash(cyc, seedOf(p))), k));
};

const dynamic: Fn = (p, out) => {
  const period = 0.3 + ((255 - p.speed) / 255) * 3;
  for (let i = 0; i < p.n; i++) {
    const x = p.t / period + hash(i, seedOf(p), 3);
    const cyc = Math.floor(x);
    const k = Math.min(1, frac(x) * 4);
    put(out, i, mix(hsv(hash(i, cyc - 1, seedOf(p))), hsv(hash(i, cyc, seedOf(p))), k));
  }
};

const colorloop: Fn = (p, out) => fill(out, p.n, hsv(frac(p.t * rate(p.speed, 0.02, 0.6))));

const rainbow: Fn = (p, out) => {
  const span = 0.5 + (p.intensity / 255) * 3;
  const sh = p.t * rate(p.speed, 0.03, 1);
  for (let i = 0; i < p.n; i++) put(out, i, hsv(frac((i / p.n) * span - sh)));
};

const rainbowRunner: Fn = (p, out) => {
  const sh = p.t * rate(p.speed, 0.05, 1);
  for (let i = 0; i < p.n; i++) {
    const v = 0.5 + 0.5 * Math.sin(2 * Math.PI * ((i / p.n) * 4 - sh * 3));
    put(out, i, scale(hsv(frac(i / p.n - sh)), v * v));
  }
};

function dot(out: Float32Array, n: number, pos: number, width: number, c: V3, add = false) {
  const lo = Math.max(0, Math.floor(pos - width));
  const hi = Math.min(n - 1, Math.ceil(pos + width));
  for (let i = lo; i <= hi; i++) {
    const k = clamp01(1 - Math.abs(i - pos) / Math.max(width, 0.6));
    if (k <= 0) continue;
    if (add) put(out, i, [out[i * 3] + c[0] * k, out[i * 3 + 1] + c[1] * k, out[i * 3 + 2] + c[2] * k]);
    else put(out, i, mix([out[i * 3], out[i * 3 + 1], out[i * 3 + 2]], c, k));
  }
}

const bounce = (x: number) => {
  const f = frac(x) * 2;
  return f < 1 ? f : 2 - f;
};

const scanFn =
  (dual: boolean): Fn =>
  (p, out) => {
    fill(out, p.n, n01(p.colors[1]));
    const pos = bounce(p.t * rate(p.speed, 0.08, 1.2)) * (p.n - 1);
    const w = 1 + (p.intensity / 255) * (p.n / 16);
    dot(out, p.n, pos, w, n01(p.colors[0]));
    if (dual) dot(out, p.n, p.n - 1 - pos, w, n01(p.colors[2]).some((v) => v > 0) ? n01(p.colors[2]) : n01(p.colors[0]));
  };

/** Larson scanner / sinelon: moving eye with a fading trail. */
const scannerFn =
  (dual: boolean, sine: boolean, rainbowEye: boolean): Fn =>
  (p, out) => {
    const r = rate(p.speed, 0.08, 1.2);
    const trail = 2 + (p.intensity / 255) * (p.n / 3);
    const posAt = (t: number) => (sine ? 0.5 - 0.5 * Math.cos(2 * Math.PI * t * r) : bounce(t * r)) * (p.n - 1);
    const pos = posAt(p.t);
    const dir = Math.sign(posAt(p.t) - posAt(p.t - 0.02)) || 1;
    for (let i = 0; i < p.n; i++) {
      const d = (pos - i) * dir;
      const k = d >= 0 ? Math.exp(-d / (trail / 3)) : d > -1.5 ? 1 + d / 1.5 : 0;
      const c = rainbowEye ? hsv(frac(p.t * 0.2 + i / p.n)) : palOrC1(p, i / p.n);
      const ki = dual ? Math.max(k, (() => {
        const d2 = (p.n - 1 - pos - i) * -dir;
        return d2 >= 0 ? Math.exp(-d2 / (trail / 3)) : 0;
      })()) : k;
      put(out, i, scale(c, ki));
    }
  };

const theaterFn =
  (rb: boolean): Fn =>
  (p, out) => {
    const step = Math.floor(p.t * rate(p.speed, 2, 25));
    const gap = 3 + Math.floor((p.intensity / 255) * 4);
    for (let i = 0; i < p.n; i++) {
      const on = (i + step) % gap === 0;
      put(out, i, on ? (rb ? hsv(frac(i / p.n + p.t * 0.1)) : n01(p.colors[0])) : n01(p.colors[1]));
    }
  };

/** WLED running_base: color 2 blended into the palette (mapped along the strip) by a moving sine/saw. */
const runningFn =
  (kind: "sine" | "saw" | "dual"): Fn =>
  (p, out) => {
    // x_scale = ix >> 2 (per LED, of 256 per wave); counter = (ms * sx) >> 9
    const waves = (Math.round(p.intensity) >> 2) / 256;
    const sh = (p.t * 1000 * p.speed) / 512 / 256;
    const bg = n01(p.colors[1]);
    for (let i = 0; i < p.n; i++) {
      const x = i * waves - sh;
      const k = kind === "saw" ? frac(x) : 0.5 + 0.5 * Math.sin(2 * Math.PI * x);
      let c = mix(bg, palOr(p, i / p.n, 0), k);
      if (kind === "dual") c = mix(c, mix(bg, palOr(p, i / p.n, 2), 0.5 + 0.5 * Math.sin(2 * Math.PI * ((p.n - 1 - i) * waves - sh))), 0.5);
      put(out, i, c);
    }
  };

/** WLED chase_color: block of color 1 moving over the palette background. */
const chaseFn =
  (variant: "color" | "rainbow" | "random"): Fn =>
  (p, out) => {
    const size = 1 + Math.floor((p.intensity / 255) * (p.n / 4));
    const pos = frac(p.t * rate(p.speed, 0.1, 1.5)) * p.n;
    const cyc = Math.floor(p.t * rate(p.speed, 0.1, 1.5));
    for (let i = 0; i < p.n; i++) {
      const inBlock = (i - pos + p.n) % p.n < size;
      const bg = variant === "rainbow" ? hsv(frac(i / p.n + p.t * 0.05)) : palOrC1(p, i / p.n);
      const fg = variant === "random" ? hsv(hash(cyc, seedOf(p))) : n01(p.colors[1]).some((v) => v > 0) ? n01(p.colors[1]) : [0, 0, 0];
      put(out, i, inBlock ? (fg as V3) : bg);
    }
  };

const chase2: Fn = (p, out) => {
  const size = 1 + Math.floor((p.intensity / 255) * 8);
  const step = Math.floor(p.t * rate(p.speed, 3, 40));
  for (let i = 0; i < p.n; i++) put(out, i, Math.floor((i + step) / size) % 2 === 0 ? n01(p.colors[0]) : n01(p.colors[1]));
};

/** WLED tricolor_chase ("Chase 3"): bands of color 3, color 1 and palette, width 1 + ix/16. */
const chase3: Fn = (p, out) => {
  const cycleMs = 50 + ((255 - Math.round(p.speed)) << 1);
  const it = Math.floor((p.t * 1000) / cycleMs);
  const width = 1 + (Math.round(p.intensity) >> 4);
  let index = it % (width * 3);
  const c3 = n01(p.colors[2]);
  const c1 = n01(p.colors[0]);
  for (let i = 0; i < p.n; i++, index++) {
    if (index > width * 3 - 1) index = 0;
    let c = c3;
    if (index > (width << 1) - 1) c = palOrC1(p, i / p.n);
    else if (index > width - 1) c = c1;
    put(out, p.n - i - 1, c);
  }
};

const chaseFlash: Fn = (p, out) => {
  const period = 0.4 + ((255 - p.speed) / 255) * 1.5;
  const k = frac(p.t / period);
  const pos = Math.floor(frac(p.t / (period * 8)) * p.n);
  for (let i = 0; i < p.n; i++) put(out, i, palOrC1(p, i / p.n));
  if (k < 0.3 && frac(k * 10) < 0.5) for (let j = 0; j < 3; j++) put(out, (pos + j) % p.n, [1, 1, 1]);
};

const twinkleFn =
  (mode: "palette" | "random" | "fox" | "up"): Fn =>
  (p, out) => {
    const density = 0.08 + (p.intensity / 255) * 0.5;
    const r = rate(p.speed, 0.2, 2.5);
    for (let i = 0; i < p.n; i++) {
      const x = p.t * r + hash(i, seedOf(p), 11);
      const slot = Math.floor(x);
      const on = hash(i, slot, seedOf(p)) < density;
      const f = frac(x);
      const env = mode === "up" ? f : Math.sin(Math.PI * f);
      const c = mode === "random" || mode === "fox" ? hsv(hash(i, slot, seedOf(p) + 5)) : palOrC1(p, i / p.n);
      put(out, i, on ? scale(c, env) : [0, 0, 0]);
    }
  };

const flicker: Fn = (p, out) => {
  const amt = 0.05 + (p.intensity / 255) * 0.5;
  const c = n01(p.colors[0]);
  for (let i = 0; i < p.n; i++) put(out, i, scale(c, 1 - amt * vnoise(p.t * rate(p.speed, 4, 30) + i * 0.7, seedOf(p) + i)));
};

const candle: Fn = (p, out) => {
  const c = n01(p.colors[0]);
  const g = vnoise(p.t * rate(p.speed, 2, 14), seedOf(p));
  for (let i = 0; i < p.n; i++) put(out, i, scale(c, 0.45 + 0.55 * g));
};

const candleMulti: Fn = (p, out) => {
  const c = n01(p.colors[0]);
  for (let i = 0; i < p.n; i++) put(out, i, scale(c, 0.4 + 0.6 * vnoise(p.t * rate(p.speed, 2, 14), seedOf(p) * 31 + Math.floor(i / 6))));
};

const sparkleFn =
  (mode: "sparkle" | "dark" | "plus" | "glitter" | "solidGlitter"): Fn =>
  (p, out) => {
    const slot = Math.floor(p.t * rate(p.speed, 8, 40));
    for (let i = 0; i < p.n; i++) {
      if (mode === "sparkle") put(out, i, n01(p.colors[1]));
      else if (mode === "glitter") put(out, i, paletteColor(p.palette, p.colors, frac(i / p.n + p.t * 0.1)));
      else put(out, i, palOrC1(p, i / p.n));
    }
    const count = 1 + Math.floor((p.intensity / 255) * (mode === "plus" ? p.n / 6 : p.n / 20));
    for (let k = 0; k < count; k++) {
      const i = Math.floor(hash(slot, k, seedOf(p)) * p.n);
      put(out, i, mode === "dark" ? n01(p.colors[1]) : mode === "sparkle" ? n01(p.colors[0]) : [1, 1, 1]);
    }
  };

const dissolveFn =
  (rnd: boolean): Fn =>
  (p, out) => {
    const period = 1 + ((255 - p.speed) / 255) * 6;
    const cyc = Math.floor(p.t / period);
    const k = frac(p.t / period) * 2;
    for (let i = 0; i < p.n; i++) {
      const th = hash(i, cyc, seedOf(p));
      const a = rnd ? hsv(hash(i, cyc, seedOf(p) + 3)) : n01(p.colors[0]);
      const b = n01(p.colors[1]);
      put(out, i, k < 1 ? (th < k ? a : b) : th < k - 1 ? b : a);
    }
  };

/** WLED mode_meteor: head of 1 + len/20 px; position = (ms * (sx/4 + 8)) mod 65536 * len / 65536. */
const meteor: Fn = (p, out) => {
  const size = 1 + Math.floor(p.n / 20);
  const head = Math.floor((((p.t * 1000 * ((Math.round(p.speed) >> 2) + 8)) % 65536) * p.n) / 65536);
  const pxPerSec = (p.n * 1000 * ((Math.round(p.speed) >> 2) + 8)) / 65536;
  // per frame (~42 fps) a pixel decays with probability (255-ix)/256 by a factor 128..255/256
  const perFrame = 1 - ((256 - p.intensity) / 256) * 0.25;
  for (let i = 0; i < p.n; i++) {
    let d = head - i;
    if (d < 0) d += p.n;
    const c = palOrC1(p, i / p.n);
    if (d < size) {
      put(out, i, scale(c, 240 / 255));
      continue;
    }
    const frames = ((d - size + 1) / pxPerSec) * 42;
    const jitter = 0.75 + 0.5 * hash(i, Math.floor(p.t * 6), seedOf(p));
    put(out, i, scale(c, (240 / 255) * Math.pow(perFrame, frames * jitter)));
  }
};

const multiComet: Fn = (p, out) => {
  fill(out, p.n, n01(p.colors[1]));
  for (let k = 0; k < 6; k++) {
    const r = rate(p.speed, 0.1, 1) * (0.6 + hash(k, seedOf(p)) * 0.8);
    const pos = frac(p.t * r + hash(k, seedOf(p), 2)) * (p.n + 10) - 5;
    for (let j = 0; j < 8; j++) dot(out, p.n, pos - j, 0.8, scale(palOrC1(p, k / 6), 1 - j / 8), true);
  }
};

const fire: Fn = (p, out) => {
  const cool = 0.8 + (1 - p.intensity / 255) * 0.9;
  const r = rate(p.speed, 0.6, 4);
  const pal = (p.palette ?? "default").toLowerCase() === "default" ? "Heat" : p.palette;
  for (let i = 0; i < p.n; i++) {
    const y = i / p.n;
    const nz = vnoise(i * 0.14 - p.t * r * 3, seedOf(p)) * 0.6 + vnoise(i * 0.4 - p.t * r * 5, seedOf(p) + 9) * 0.4;
    const heat = clamp01((1 - y * cool) * (0.35 + 0.75 * nz));
    put(out, i, paletteColor(pal, p.colors, heat * 0.98));
  }
};

/** Palette flowing along the strip (Gradient, Palette, Colorwaves, Pride, Pacifica, Plasma, Noise...). */
const flowFn =
  (pal?: string, waves = 1): Fn =>
  (p, out) => {
    const sh = p.t * rate(p.speed, 0.02, 0.5);
    const name = pal ?? p.palette;
    for (let i = 0; i < p.n; i++) {
      const x = i / p.n;
      const v = 0.55 + 0.45 * Math.sin(2 * Math.PI * (x * waves * 2 + sh * 2.3) + Math.sin(2 * Math.PI * (x * 1.3 - sh)));
      put(out, i, scale(paletteColor(name, p.colors, x * (0.5 + p.intensity / 255) + sh), waves > 1 ? v : 1));
    }
  };

/** Generic fallback: shimmer of the palette colors. */
const shimmer: Fn = (p, out) => {
  const sh = p.t * rate(p.speed, 0.05, 0.6);
  for (let i = 0; i < p.n; i++) {
    const v = 0.35 + 0.65 * vnoise(i * 0.25 + p.t * rate(p.speed, 0.5, 4), seedOf(p) + 17);
    put(out, i, scale(paletteColor(p.palette, p.colors, i / p.n + sh), v));
  }
};

const loading: Fn = (p, out) => {
  const k = frac(p.t * rate(p.speed, 0.1, 1));
  const lit = k * p.n;
  for (let i = 0; i < p.n; i++) put(out, i, i < lit ? palOrC1(p, i / p.n) : n01(p.colors[1]));
};

const percent: Fn = (p, out) => {
  const lit = Math.round((p.intensity / 255) * p.n);
  const v = 0.9 + 0.1 * Math.sin(p.t * 2);
  for (let i = 0; i < p.n; i++) put(out, i, i < lit ? scale(n01(p.colors[0]), v) : n01(p.colors[1]));
};

const lightning: Fn = (p, out) => {
  const slot = Math.floor(p.t * rate(p.speed, 1, 6));
  fill(out, p.n, n01(p.colors[1]));
  if (hash(slot, seedOf(p)) < 0.35 + (p.intensity / 255) * 0.4) {
    const a = Math.floor(hash(slot, 1, seedOf(p)) * p.n);
    const len = 4 + Math.floor(hash(slot, 2, seedOf(p)) * (p.n / 2));
    const flick = frac(p.t * rate(p.speed, 1, 6) * 7) < 0.5 ? 1 : 0.3;
    for (let i = a; i < Math.min(p.n, a + len); i++) put(out, i, scale(n01(p.colors[0]).some((v) => v > 0) ? n01(p.colors[0]) : [1, 1, 1], flick));
  }
};

const bouncingBalls: Fn = (p, out) => {
  fill(out, p.n, n01(p.colors[1]));
  const balls = 1 + Math.floor((p.intensity / 255) * 7);
  for (let k = 0; k < balls; k++) {
    const r = rate(p.speed, 0.2, 1.2) * (0.7 + hash(k, seedOf(p)) * 0.6);
    const h = Math.abs(Math.sin(Math.PI * (p.t * r + hash(k, seedOf(p), 4))));
    dot(out, p.n, h * (p.n - 1), 1.2, palOrC1(p, k / balls).some((v) => v > 0) ? hsv(k / balls) : hsv(k / balls), false);
  }
};

/** Bursts that grow and fade at random positions (Fireworks, Rain, Popcorn, Drip, Ripple, Starburst...). */
const burstsFn =
  (rb: boolean): Fn =>
  (p, out) => {
    fill(out, p.n, n01(p.colors[1]));
    const r = rate(p.speed, 0.5, 4);
    const count = 2 + Math.floor((p.intensity / 255) * 6);
    for (let k = 0; k < count; k++) {
      const x = p.t * r * 0.5 + hash(k, seedOf(p), 21);
      const slot = Math.floor(x);
      const f = frac(x);
      const pos = hash(k, slot, seedOf(p)) * p.n;
      const c = rb ? hsv(hash(k, slot, seedOf(p) + 1)) : palOrC1(p, hash(k, slot, 3));
      dot(out, p.n, pos, 1 + f * (p.n / 12), scale(c, 1 - f), true);
    }
  };

const dotsFn =
  (count: number): Fn =>
  (p, out) => {
    fill(out, p.n, n01(p.colors[1]));
    for (let k = 0; k < count; k++) {
      const pos = (0.5 + 0.45 * Math.sin(p.t * rate(p.speed, 0.2, 2) * (1 + k * 0.37) + k * 2.1)) * (p.n - 1);
      dot(out, p.n, pos, 1.5, k % 2 ? n01(p.colors[0]) : palOrC1(p, k / count));
    }
  };

const trafficLight: Fn = (p, out) => {
  const phase = Math.floor(p.t * rate(p.speed, 0.2, 2)) % 4;
  const cols: V3[] = [[1, 0, 0], [1, 0.7, 0], [0, 1, 0], [1, 0.7, 0]];
  for (let i = 0; i < p.n; i++) {
    const block = Math.floor((i / p.n) * 3);
    put(out, i, block === [0, 1, 2, 1][phase] ? cols[phase] : n01(p.colors[1]));
  }
};

const tvSimulator: Fn = (p, out) => {
  const slot = Math.floor(p.t * rate(p.speed, 0.5, 4));
  const base = hsv(hash(slot, seedOf(p)), 0.3 + hash(slot, 2) * 0.5, 0.3 + hash(slot, 3) * 0.7);
  for (let i = 0; i < p.n; i++) put(out, i, scale(base, 0.7 + 0.3 * vnoise(i * 0.1 + p.t * 3, slot)));
};

const sunrise: Fn = (p, out) => {
  const k = frac(p.t / (20 + ((255 - p.speed) / 255) * 100));
  fill(out, p.n, scale(mix([0.6, 0.05, 0], [1, 0.85, 0.6], k), 0.15 + 0.85 * k));
};

// ---------- registry ----------

const EFFECTS: Record<string, Fn> = {
  blink,
  blinkRainbow,
  strobe,
  strobeRainbow,
  strobeMega,
  breathe,
  heartbeat,
  fade,
  wipe,
  wipeRandom,
  sweep,
  randomColors,
  dynamic,
  colorloop,
  rainbow,
  rainbowRunner,
  scan: scanFn(false),
  scanDual: scanFn(true),
  scanner: scannerFn(false, false, false),
  scannerDual: scannerFn(true, false, false),
  sinelon: scannerFn(false, true, false),
  sinelonRainbow: scannerFn(false, true, true),
  theater: theaterFn(false),
  theaterRainbow: theaterFn(true),
  running: runningFn("sine"),
  runningDual: runningFn("dual"),
  saw: runningFn("saw"),
  chase: chaseFn("color"),
  chaseRainbow: chaseFn("rainbow"),
  chaseRandom: chaseFn("random"),
  chase2,
  chase3,
  chaseFlash,
  twinkle: twinkleFn("palette"),
  twinkleRandom: twinkleFn("random"),
  twinkleFox: twinkleFn("fox"),
  twinkleUp: twinkleFn("up"),
  flicker,
  candle,
  candleMulti,
  sparkle: sparkleFn("sparkle"),
  sparkleDark: sparkleFn("dark"),
  sparklePlus: sparkleFn("plus"),
  glitter: sparkleFn("glitter"),
  dissolve: dissolveFn(false),
  dissolveRandom: dissolveFn(true),
  meteor,
  multiComet,
  fire,
  gradient: flowFn(undefined, 1),
  colorwaves: flowFn(undefined, 3),
  pride: flowFn("Rainbow", 3),
  pacifica: flowFn("Ocean", 3),
  aurora: flowFn("Aurora", 2),
  loading,
  percent,
  lightning,
  bouncingBalls,
  bursts: burstsFn(false),
  burstsRainbow: burstsFn(true),
  dots: dotsFn(2),
  trafficLight,
  tvSimulator,
  sunrise,
  shimmer,
};

export const EFFECT_IDS = Object.keys(EFFECTS);

/** Simulations drawn with the selected palette (the others use the light's colors or a fixed palette). */
const PALETTE_FX = new Set(["running", "runningDual", "saw", "gradient", "colorwaves", "meteor", "multiComet", "twinkle", "twinkleUp", "fire", "chase", "chaseRandom", "chase3", "chaseFlash", "sparkleDark", "sparklePlus", "glitter", "loading", "bursts", "dots", "scanner", "scannerDual", "sinelon", "shimmer"]);
export const usesPalette = (id: string) => PALETTE_FX.has(id);

/** Effect name (case-insensitive) -> [id, specific simulation?]. */
const NAMES: Record<string, [string, boolean]> = {
  // WLED
  blink: ["blink", true],
  breathe: ["breathe", true],
  wipe: ["wipe", true],
  "wipe random": ["wipeRandom", true],
  "random colors": ["randomColors", true],
  sweep: ["sweep", true],
  "sweep random": ["wipeRandom", false],
  dynamic: ["dynamic", true],
  "dynamic smooth": ["dynamic", true],
  colorloop: ["colorloop", true],
  rainbow: ["rainbow", true],
  scan: ["scan", true],
  "scan dual": ["scanDual", true],
  fade: ["fade", true],
  theater: ["theater", true],
  "theater rainbow": ["theaterRainbow", true],
  running: ["running", true],
  "running dual": ["runningDual", true],
  saw: ["saw", true],
  twinkle: ["twinkle", true],
  dissolve: ["dissolve", true],
  "dissolve rnd": ["dissolveRandom", true],
  sparkle: ["sparkle", true],
  "sparkle dark": ["sparkleDark", true],
  "sparkle+": ["sparklePlus", true],
  strobe: ["strobe", true],
  "strobe rainbow": ["strobeRainbow", true],
  "strobe mega": ["strobeMega", true],
  "blink rainbow": ["blinkRainbow", true],
  android: ["loading", false],
  chase: ["chase", true],
  "chase random": ["chaseRandom", true],
  "chase rainbow": ["chaseRainbow", true],
  "chase flash": ["chaseFlash", true],
  "chase flash rnd": ["chaseFlash", false],
  "rainbow runner": ["rainbowRunner", true],
  colorful: ["chase2", false],
  "traffic light": ["trafficLight", true],
  "chase 2": ["chase2", true],
  aurora: ["aurora", false],
  stream: ["running", false],
  "stream 2": ["running", false],
  scanner: ["scanner", true],
  "scanner dual": ["scannerDual", true],
  lighthouse: ["scanner", false],
  fireworks: ["bursts", true],
  "fireworks starburst": ["burstsRainbow", false],
  "fireworks 1d": ["bursts", false],
  rain: ["bursts", false],
  tetrix: ["wipeRandom", false],
  "fire flicker": ["flicker", true],
  gradient: ["gradient", true],
  loading: ["loading", true],
  "rolling balls": ["bouncingBalls", false],
  fairy: ["twinkleUp", false],
  "two dots": ["dots", true],
  fairytwinkle: ["twinkleUp", false],
  "chase 3": ["chase3", true],
  "tri wipe": ["wipe", false],
  "tri fade": ["fade", false],
  lightning: ["lightning", true],
  icu: ["dots", false],
  "multi comet": ["multiComet", true],
  oscillate: ["dots", false],
  "pride 2015": ["pride", true],
  juggle: ["dots", false],
  palette: ["gradient", true],
  "fire 2012": ["fire", true],
  colorwaves: ["colorwaves", true],
  bpm: ["colorwaves", false],
  "fill noise": ["colorwaves", false],
  "noise 1": ["colorwaves", false],
  "noise 2": ["colorwaves", false],
  "noise 3": ["colorwaves", false],
  "noise 4": ["colorwaves", false],
  colortwinkles: ["twinkleRandom", false],
  lake: ["pacifica", false],
  meteor: ["meteor", true],
  "meteor smooth": ["meteor", true],
  railway: ["chase2", false],
  ripple: ["bursts", false],
  "ripple rainbow": ["burstsRainbow", false],
  twinklefox: ["twinkleFox", true],
  twinklecat: ["twinkleFox", false],
  "halloween eyes": ["dots", false],
  spots: ["theater", false],
  "spots fade": ["theater", false],
  glitter: ["glitter", true],
  "solid glitter": ["sparklePlus", false],
  candle: ["candle", true],
  "candle multi": ["candleMulti", true],
  "bouncing balls": ["bouncingBalls", true],
  sinelon: ["sinelon", true],
  "sinelon dual": ["scannerDual", false],
  "sinelon rainbow": ["sinelonRainbow", true],
  popcorn: ["bursts", false],
  drip: ["bursts", false],
  plasma: ["colorwaves", false],
  percent: ["percent", true],
  heartbeat: ["heartbeat", true],
  pacifica: ["pacifica", true],
  sunrise: ["sunrise", true],
  phased: ["colorwaves", false],
  "phased noise": ["colorwaves", false],
  twinkleup: ["twinkleUp", true],
  "noise pal": ["colorwaves", false],
  sine: ["running", false],
  flow: ["colorwaves", false],
  "tv simulator": ["tvSimulator", true],
  "ps fire 1d": ["fire", false],
  "ps fire": ["fire", false],
  // ESPHome built-ins (default names)
  "color wipe": ["wipeRandom", true],
  "random twinkle": ["twinkleRandom", true],
  pulse: ["breathe", true],
  random: ["randomColors", true],
  flicker: ["flicker", true],
};

const STATIC = new Set(["", "none", "solid", "off", "solid pattern", "solid pattern tri", "copy segment", "image"]);

export interface ResolvedEffect {
  id: string;
  /** true: a specific simulation of that effect; false: approximated by a similar one or the generic shimmer */
  exact: boolean;
}

/** null means "no animation" (solid color). */
export function resolveEffect(name: string | null | undefined): ResolvedEffect | null {
  const key = (name ?? "").toLowerCase().trim();
  if (STATIC.has(key)) return null;
  const hit = NAMES[key];
  if (hit) return { id: hit[0], exact: hit[1] };
  if (key.includes("fire")) return { id: "fire", exact: false };
  if (key.includes("rainbow")) return { id: "rainbow", exact: false };
  if (key.includes("chase")) return { id: "chase", exact: false };
  if (key.includes("twinkle")) return { id: "twinkleRandom", exact: false };
  if (key.includes("scan")) return { id: "scanner", exact: false };
  return { id: "shimmer", exact: false };
}

/** Renders one frame of an effect (by name, or by id when byId) into out. Returns the resolution used. */
export function renderEffect(nameOrId: string, p: FxInput, out: Float32Array, byId = false): ResolvedEffect | null {
  const r = byId ? { id: nameOrId, exact: true } : resolveEffect(nameOrId);
  const fn = r && EFFECTS[r.id];
  if (!fn) {
    fill(out, p.n, n01(p.colors[0]));
    return null;
  }
  fn(p, out);
  return r;
}
