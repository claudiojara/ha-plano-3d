/**
 * The sleigh's model (assets-src/sleigh.py → ha-plano-3d-sleigh.glb): a file next to the card's script, fetched
 * only when the moment launches (or in the countdown's last hour, so every screen starts together). If it cannot
 * load, the low-poly boxes fly instead.
 */
import type { Countdown } from "./xmas";

/** The model's file name: a release asset (HACS downloads every asset of the release into the card's folder). */
export const SLEIGH_FILE = "ha-plano-3d-sleigh.glb";

/**
 * The model's address, next to the module that asks for it (the card's bundle once built), with the card's
 * `version`: Home Assistant serves these files cached for a month, and a new model must come with its script.
 */
export function sleighModelUrl(moduleUrl: string, version?: string): string {
  const u = new URL(SLEIGH_FILE, moduleUrl);
  if (version) u.searchParams.set("v", version);
  return u.href;
}

/** Fetch the model ahead: in the countdown's last hour. */
export function shouldPreload(c: Countdown | null): boolean {
  return c?.kind === "clock";
}

/** The boxes may give way to the model only while the sleigh is still a far spark (the flight's first act). */
export function canSwap(k: number): boolean {
  return k < 0.2;
}

/** The bone the «wave» clip moves (the gift-bringer's free arm). */
export const WAVE_BONE = "arm_r";

/**
 * Whether a clip keeps a track («node.property»): the exporter writes every bone into every clip, so «wave» keeps
 * only the waving arm and «trot» leaves it alone; mixing both would otherwise halve each other.
 */
export function keepTrack(clip: string, track: string): boolean {
  const node = track.slice(0, track.lastIndexOf("."));
  if (clip === "wave") return node === WAVE_BONE;
  if (clip === "trot") return node !== WAVE_BONE;
  return true;
}

/** One load shared by every caller; a failed or hung load gives null and the next request tries again. */
export class ModelCache<T> {
  private pending?: Promise<T | null>;
  private model?: T;

  constructor(
    private load: () => Promise<T>,
    private timeoutMs = 15_000,
  ) {}

  get ready(): T | undefined {
    return this.model;
  }

  request(): Promise<T | null> {
    if (this.model !== undefined) return Promise.resolve(this.model);
    this.pending ??= new Promise<T | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), this.timeoutMs);
      this.load().then(
        (m) => {
          clearTimeout(timer);
          this.model = m;
          resolve(m);
        },
        () => {
          clearTimeout(timer);
          resolve(null);
        },
      );
    }).then((m) => {
      if (m === null) this.pending = undefined;
      return m;
    });
    return this.pending;
  }
}
