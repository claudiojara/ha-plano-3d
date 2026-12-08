/**
 * `xmas.moment`'s finale and farewell, as pure functions of the flight's fraction `k` (0..1 over SLEIGH_MS):
 * over the tree a rain of sparkles falls and its star flashes (the 25th's presents open at that instant, see
 * giftsDuringMoment), the gift-bringer waves at the close pass, and at the end the sleigh shrinks into a point of
 * light that bursts into a four-point star. Also the twinkle of the lantern and the bells (glow_* nodes of the GLB).
 */
import type { V3 } from "./sleigh-path";
import { FINALE_K, SLEIGH_MS } from "./xmas";

/** When the gift-bringer starts waving (the wave clip lasts ~2 s, ending around the finale). */
export const WAVE_K = 0.36;

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

const FLASH = 1800 / SLEIGH_MS;

/** The tree star's flash: 1 at FINALE_K, fading out over ~1.8 s; 0 before and after. */
export function finaleFlash(k: number): number {
  const d = k - FINALE_K;
  if (d < 0 || d >= FLASH) return 0;
  return (1 - d / FLASH) ** 2;
}

/** The sparkle rain over the tree spawns from just before the flash to ~2 s after it. */
export function rainOn(k: number): boolean {
  return k >= FINALE_K - 0.01 && k < FINALE_K + 0.1;
}

/** Where the finale happens: on the tree's star, or over the middle of the room without a tree. */
export function finaleSpot(treeTop: V3 | undefined, roomHeight: number): V3 {
  return treeTop ? [...treeTop] : [0, roomHeight * 0.6, 0];
}

/** `mark` was passed between the previous frame (`prev`) and this one. */
export function crossed(prev: number, k: number, mark: number): boolean {
  return prev < mark && k >= mark;
}

// while the leaving sleigh is still well inside the frame (about 0.7 of the way to its upper right corner)
const SHRINK: [number, number] = [0.8, 0.87];
const BURST = 0.87;
const BURST_END = 0.96;

/**
 * The farewell: `body` the sleigh's size (1 → 0 while it shrinks), `spark` how bright the point of light around it
 * is (0..1, growing as it shrinks), `star` the four-point star's opacity and `starScale` its size (against the
 * spark's), bursting and fading out before the end.
 */
export function exitFx(k: number): { body: number; spark: number; star: number; starScale: number } {
  const body = 1 - smooth(SHRINK[0], SHRINK[1], k);
  const spark = k < BURST ? smooth(SHRINK[0] - 0.04, SHRINK[1], k) : Math.max(0, 1 - (k - BURST) / 0.03);
  if (k < BURST || k >= BURST_END) return { body, spark, star: 0, starScale: 0 };
  const f = (k - BURST) / (BURST_END - BURST);
  return { body, spark, star: Math.min(1, f * 8) * (1 - f) ** 1.2, starScale: 0.6 + 2.4 * (1 - (1 - f) ** 3) };
}

const hash = (i: number) => {
  const s = Math.sin(i * 91.7 + 13.1) * 43758.5453;
  return s - Math.floor(s);
};

/** Brightness (0..1) of glow `i` at time `t` (s): 0 the lantern (a soft flicker), 1.. the bells (twinkling). */
export function glowLevel(i: number, t: number): number {
  if (i === 0) return 0.9 + 0.05 * Math.sin(t * 9.1) + 0.04 * Math.sin(t * 23.7 + 1.3);
  const p = hash(i) * Math.PI * 2;
  const w = 5 + hash(i + 7) * 4;
  const s = 0.5 + 0.5 * Math.sin(t * w + p);
  return 0.25 + 0.75 * s ** 3;
}
