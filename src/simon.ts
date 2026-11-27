/**
 * «Simon» with the room's lamps, only while simulating: the 3D lamps light up in a sequence and the person
 * repeats it by tapping them (or with the panel's buttons / keys 1–4). It is drawn in the 3D scene only:
 * it never sends anything to Home Assistant and does not touch the simulated states either (the lamps are
 * shown through a display override). No scores are kept.
 */
import type { Rng } from "./simulation";
import type { Rgb } from "./types";
import { realTimers, type Timers } from "./roulette";

/** The pads' colours (green, red, yellow, blue), in order. */
export const SIMON_COLORS: Rgb[] = [
  [40, 200, 80],
  [235, 50, 40],
  [250, 205, 30],
  [40, 110, 245],
];
export const MAX_PADS = 4;
/** Reach this length and the game is won. */
export const WIN_LENGTH = 8;

/**
 * The lamps to play with: up to four of the card's lights, spread out (greedy farthest-first from the first
 * one), so the pads are easy to tell apart. Needs at least two.
 */
export function simonPads(lights: readonly { entity: string; position: [number, number, number] }[]): string[] {
  if (lights.length < 2) return [];
  const picked = [lights[0]];
  while (picked.length < Math.min(MAX_PADS, lights.length)) {
    let best = -1;
    let bestD = -1;
    lights.forEach((l, i) => {
      if (picked.includes(l)) return;
      const d = Math.min(...picked.map((p) => Math.hypot(p.position[0] - l.position[0], p.position[1] - l.position[1], p.position[2] - l.position[2])));
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    });
    picked.push(lights[best]);
  }
  return picked.map((l) => l.entity);
}

export type SimonState = "idle" | "showing" | "input" | "won" | "lost";

/** The rules: a growing random sequence; a wrong pad loses; WIN_LENGTH correct rounds win. */
export class SimonGame {
  seq: number[] = [];
  state: SimonState = "idle";
  /** pads pressed correctly in the current round */
  pos = 0;

  constructor(
    readonly pads: number,
    private rng: Rng,
    readonly winLength = WIN_LENGTH,
  ) {}

  private add() {
    this.seq.push(Math.min(this.pads - 1, Math.floor(this.rng() * this.pads)));
  }

  start() {
    this.seq = [];
    this.add();
    this.pos = 0;
    this.state = "showing";
  }

  /** The sequence has been shown: the person's turn. */
  shown() {
    if (this.state === "showing") this.state = "input";
    this.pos = 0;
  }

  /** A pad pressed: "ok" (keep going), "round" (round complete, a longer sequence comes), "won", "lost" or "ignored". */
  press(pad: number): "ok" | "round" | "won" | "lost" | "ignored" {
    if (this.state !== "input") return "ignored";
    if (pad !== this.seq[this.pos]) {
      this.state = "lost";
      return "lost";
    }
    this.pos++;
    if (this.pos < this.seq.length) return "ok";
    if (this.seq.length >= this.winLength) {
      this.state = "won";
      return "won";
    }
    this.add();
    this.state = "showing";
    return "round";
  }

  get level(): number {
    return this.seq.length;
  }
}

/** How long a pad stays lit while showing, and the pause between pads (ms); a bit faster each round. */
export const showTiming = (level: number) => ({ on: Math.max(320, 620 - level * 35), gap: Math.max(140, 260 - level * 15) });

export interface SimonDisplay {
  /** light up pad `i` (its lamp in 3D) or turn every pad's lamp back to how it is shown normally (null) */
  light(pad: number | null): void;
  /** the state changed (the panel re-renders) */
  changed(): void;
}

/**
 * Plays a game on a display: shows the sequence, takes presses (each lights its pad briefly), then the next
 * round. Only the display is touched. stop() ends it and restores the lamps.
 */
export class SimonRunner {
  private handles = new Set<unknown>();
  private stopped = false;

  constructor(
    readonly game: SimonGame,
    private display: SimonDisplay,
    private timers: Timers = realTimers,
  ) {}

  private later(fn: () => void, ms: number) {
    const h = this.timers.set(() => {
      this.handles.delete(h);
      if (!this.stopped) fn();
    }, ms);
    this.handles.add(h);
  }

  start() {
    this.game.start();
    this.display.changed();
    this.later(() => this.show(), 500);
  }

  private show() {
    const { on, gap } = showTiming(this.game.level);
    let t = 0;
    for (const pad of this.game.seq) {
      this.later(() => this.display.light(pad), t);
      this.later(() => this.display.light(null), t + on);
      t += on + gap;
    }
    this.later(() => {
      this.game.shown();
      this.display.changed();
    }, t);
  }

  /** The person pressed pad `i` (a lamp in 3D, a button, a key). */
  press(i: number) {
    const r = this.game.press(i);
    if (r === "ignored") return r;
    this.display.light(i);
    this.later(() => this.display.light(null), 260);
    if (r === "round") this.later(() => this.show(), 900);
    this.display.changed();
    return r;
  }

  stop() {
    this.stopped = true;
    for (const h of this.handles) this.timers.clear(h);
    this.handles.clear();
    this.display.light(null);
  }
}
