/**
 * "Modo ahorro" (power saving) and frame pacing: a 30 fps cap for every animation the render loop runs,
 * a pixel-ratio cap, and no decorative motion (orbit, idle sway, flicker, rain, print animation).
 * Light fades still run (they are about realism), at the cap. Also a small FPS meter for the harness.
 */
export interface PowerProfile {
  /** max rendered frames per second (null = display rate) */
  fpsCap: number | null;
  maxPixelRatio: number | null;
  /** pumpkin flicker, rain, print animation */
  decorativeMotion: boolean;
  /** idle sway after a Vistas move */
  sway: boolean;
  /** auto-orbit allowed */
  orbit: boolean;
}

export function powerProfile(powerSaving: boolean, reducedMotion: boolean): PowerProfile {
  return {
    fpsCap: powerSaving ? 30 : null,
    maxPixelRatio: powerSaving ? 1 : null,
    decorativeMotion: !powerSaving && !reducedMotion,
    sway: !powerSaving && !reducedMotion,
    orbit: !powerSaving,
  };
}

/** True if a frame may be rendered at `now` given the last rendered one (2 ms tolerance for vsync jitter). */
export function shouldRenderFrame(now: number, lastFrame: number, cap: number | null): boolean {
  if (!cap) return true;
  return now - lastFrame >= 1000 / cap - 2;
}

/** Rendered frames in the last second (debug: the harness reads it). */
export class FpsMeter {
  private times: number[] = [];
  push(t: number) {
    this.times.push(t);
    if (this.times.length > 240) this.times.shift();
  }
  fps(now: number): number {
    return this.times.filter((t) => now - t < 1000 && t <= now).length;
  }
}

export const POWER_KEY = "ha-plano-3d:ahorro";
type Store = Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem">>;

/** YAML default overridden by this browser's choice. */
export function loadPowerSaving(fallback: boolean, storage: Store | null | undefined): boolean {
  try {
    const v = storage?.getItem(POWER_KEY);
    return v === "1" ? true : v === "0" ? false : fallback;
  } catch {
    return fallback;
  }
}

export function savePowerSaving(on: boolean, storage: Store | null | undefined) {
  try {
    storage?.setItem?.(POWER_KEY, on ? "1" : "0");
  } catch {
    /* private mode: ignore */
  }
}
