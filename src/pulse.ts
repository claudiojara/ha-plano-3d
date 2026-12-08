/**
 * Christmas lights on the beat (`xmas.music` playing): the tree, the eaves string and the window lights pulse with
 * the energy of the WLED live frame the card already reads, or, without a live view, twinkle faster. Pure, so the
 * tests and the scene see the same thing. The live frame is the effect's brightness, not audio: PulseMeter
 * normalises it to its recent range and smooths it (fast up, slower down) so it neither stays flat nor strobes.
 */
import { twinkle, TWINKLE_MS } from "./devices";

/** Redraw step of the pulse (ms): at most 20 redraws a second. */
export const PULSE_MS = 50;
/** The faster twinkle without a live view: the slow twinkle's clock runs this much quicker. */
export const FAST_SPEED = 2.4;

/** A frame's energy (0..1): the mean over its LEDs of each one's brightest channel (a red beat counts as bright). */
export function frameEnergy(rgb: Uint8Array, count: number): number {
  if (count <= 0) return 0;
  let sum = 0;
  for (let i = 0; i < count; i++) sum += Math.max(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
  return sum / (count * 255);
}

/** Narrowest range normalised to the full pulse: below it (a still effect, noise) the pulse rests in the middle. */
const MIN_SPAN = 0.06;
/** How fast the remembered low and high drift back towards the signal (energy units a second). */
const DRIFT = 0.05;
const ATTACK = 0.65;
const RELEASE = 0.3;

/** Normalises the frame energy to its recent low..high and smooths it: push one sample, get the pulse (0..1). */
export class PulseMeter {
  private lo = NaN;
  private hi = NaN;
  private out = 0.5;
  private last = 0;

  push(energy: number, now: number): number {
    const e = Math.max(0, energy);
    if (Number.isNaN(this.lo)) {
      this.lo = this.hi = e;
      this.last = now;
    }
    const drift = (DRIFT * Math.max(0, now - this.last)) / 1000;
    this.last = now;
    this.hi = Math.max(e, this.hi - drift);
    this.lo = Math.min(e, this.lo + drift);
    const span = Math.max(this.hi - this.lo, MIN_SPAN);
    const target = Math.min(1, Math.max(0, 0.5 + (e - (this.hi + this.lo) / 2) / span));
    this.out += (target - this.out) * (target > this.out ? ATTACK : RELEASE);
    return Math.min(1, Math.max(0, this.out));
  }
}

/** A bulb's brightness on the beat (0..1): dim between beats, bright on them, each bulb a little different. */
export function pulseLevel(energy: number, phase: number): number {
  const e = Math.min(1, Math.max(0, energy));
  return 0.22 + 0.78 * e * (0.92 + 0.08 * Math.sin(phase * 6.283 * 3));
}

export type PulseMode = "off" | "live" | "fast";

/**
 * What the Christmas lights do: "live" (pulse from the WLED live frame) or "fast" (a quicker twinkle, no live view)
 * while the mode is on, the music plays and motion is allowed; otherwise "off" (their normal slow twinkle, or still
 * in Modo ahorro and with reduced motion).
 */
export function pulseMode(s: { on: boolean; playing: boolean; motion: boolean; live: boolean }): PulseMode {
  if (!s.on || !s.playing || !s.motion) return "off";
  return s.live ? "live" : "fast";
}

/** A bulb's brightness at time `t` (s) in a pulse mode: the slow twinkle, the quicker one, or the beat. */
export function bulbLevel(mode: PulseMode, t: number, phase: number, energy: number): number {
  if (mode === "live") return pulseLevel(energy, phase);
  return twinkle(mode === "fast" ? t * FAST_SPEED : t, phase);
}

/** How often the lights are redrawn in a mode (ms). */
export function stepMs(mode: PulseMode): number {
  return mode === "off" ? TWINKLE_MS : PULSE_MS;
}

/** How much a pulsing light's halo grows (its opacity is multiplied): 1 off, the beat live, a quick breath otherwise. */
export function haloScale(mode: PulseMode, t: number, energy: number): number {
  if (mode === "off") return 1;
  if (mode === "live") return 0.45 + 0.9 * Math.min(1, Math.max(0, energy));
  return 0.7 + 0.45 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 1.6));
}
