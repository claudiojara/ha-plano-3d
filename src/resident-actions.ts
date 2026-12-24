/**
 * A resident's panel (tap a pet in the room): send it to a place of the house (up a pet ladder onto the sofa too),
 * give it an order (stroll, turn round, sit, lie down, get up, climb up / get down, wag, look around, laugh, yawn, cuddle up with its ears
 * back, hop, pass gas and dislike the smell) or build a program, steps that run one after
 * another (and again and again with «Repetir», for half an hour at most). While it obeys, the states do not move
 * it; it goes back to what they say ten minutes after the last order ends, or at once with «Que haga lo suyo».
 *
 * Pure parts: the places, the orders a model can do, the steps and a program's runner. The card drives the scene
 * through a ResidentDriver (residents-scene.ts carries the orders out).
 */
import type { PresenceSensor } from "./presence";
import type { RoomSpec } from "./room";
import { freeSpot, homePoint, obstacles, restSpot, type Spot, type XY } from "./residents";

/** An order to the 3D resident (residents-scene.ts); the promise of each settles when it is done. */
export type ResidentCommand = { go: Spot } | { spin: number } | { perform: string; loops?: number; ms?: number } | { sit: boolean };

export type ActId = "stroll" | "spin" | "sit" | "lie" | "up" | "climb" | "down" | "wag" | "look" | "laugh" | "yawn" | "cuddle" | "hop" | "gas";

export interface ActDef {
  id: ActId;
  icon: string;
  /** the clips that play it, the first one the model has wins; none: every resident can (a built-in look too) */
  clips?: string[];
  /** only in a room with a place up high (room.climbs) */
  climb?: true;
}

export const ACTS: readonly ActDef[] = [
  { id: "stroll", icon: "mdi:paw" },
  { id: "spin", icon: "mdi:rotate-360" },
  { id: "sit", icon: "mdi:seat" },
  { id: "lie", icon: "mdi:bed-outline" },
  { id: "up", icon: "mdi:arrow-up-circle-outline" },
  { id: "climb", icon: "mdi:stairs-up", climb: true },
  { id: "down", icon: "mdi:stairs-down", climb: true },
  { id: "wag", icon: "mdi:dog-side", clips: ["wag"] },
  { id: "look", icon: "mdi:eye-outline", clips: ["look", "idle"] },
  { id: "laugh", icon: "mdi:emoticon-excited-outline", clips: ["laugh"] },
  { id: "yawn", icon: "mdi:sleep", clips: ["yawn"] },
  { id: "cuddle", icon: "mdi:heart-outline", clips: ["cuddle"] },
  { id: "hop", icon: "mdi:rabbit", clips: ["hop"] },
  { id: "gas", icon: "mdi:weather-windy", clips: ["gas"] },
];

/** How many times an order's clip plays. */
const LOOPS: Partial<Record<ActId, number>> = { wag: 2, hop: 3 };

/**
 * The orders a resident whose model brings `clips` can do (a built-in look: moving and resting ones only); climbing
 * up and getting down only in a room with a place up high.
 */
export function actsFor(clips: readonly string[], climbs = false): ActDef[] {
  return ACTS.filter((a) => (a.climb ? climbs : !a.clips || a.clips.some((c) => clips.includes(c))));
}

// ---------- places ----------

export interface Place {
  /** "home", "tv", "climb:<n>", "place:<n>", "view:<id>" or "zone:<entity>" */
  id: string;
  kind: "home" | "tv" | "climb" | "place" | "zone";
  /** its name (a zone's may be missing: the card shows the sensor's) */
  name?: string;
  /** the presence zone's entity */
  zone?: string;
  at: XY;
  /** the way it faces there (radians, room x/y; 0 = +x); towards the room's centre when omitted */
  heading?: number;
  /** up high (kind "climb"): room.climbs[climb], its height there */
  climb?: number;
  z?: number;
}

/** Two places nearer than this (m) are the same: the first one stays. */
const SAME_PLACE = 0.6;

/**
 * Where a resident can be sent: its place (where it rests at home), in front of the TV, the room's `places`
 * (or, without them, its named views: «Living», «Comedor»…), then the presence zones. Repeated names and places
 * nearer than 60 cm to an earlier one are left out.
 */
export function residentPlaces(room: RoomSpec, presence: readonly PresenceSensor[]): Place[] {
  const all: Place[] = [{ id: "home", kind: "home", at: homePoint(room) }];
  if (room.tv) all.push({ id: "tv", kind: "tv", at: [room.tv.screen[0], room.tv.screen[1] + 1.3], heading: -Math.PI / 2 });
  (room.climbs ?? []).forEach((c, i) => {
    const top = c.path[c.path.length - 1];
    const prev = c.path[c.path.length - 2];
    all.push({ id: `climb:${i}`, kind: "climb", name: c.name, at: [top[0], top[1]], z: top[2], climb: i, heading: c.heading ?? Math.atan2(top[1] - prev[1], top[0] - prev[0]) });
  });
  if (room.places?.length) room.places.forEach((p, i) => all.push({ id: `place:${i}`, kind: "place", name: p.name, at: p.at }));
  else for (const v of room.views) all.push({ id: `view:${v.id}`, kind: "place", name: v.name, at: [v.target[0], v.target[1]] });
  for (const z of presence.flatMap((s) => s.zones)) {
    const [x0, x1, y0, y1] = z.area;
    all.push({ id: `zone:${z.entity}`, kind: "zone", zone: z.entity, ...(z.name ? { name: z.name } : {}), at: [(x0 + x1) / 2, (y0 + y1) / 2] });
  }
  const out: Place[] = [];
  for (const p of all) {
    const name = p.name?.trim().toLowerCase();
    if (name && out.some((q) => q.name?.trim().toLowerCase() === name)) continue;
    if (out.some((q) => Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]) < SAME_PLACE)) continue;
    out.push(p);
  }
  return out;
}

/** Where resident number `index` stands at `place` (a free floor point near it; up high, the top of its climb), awake. */
export function placeSpot(place: Place, room: RoomSpec, index: number, size?: number): Spot {
  if (place.climb !== undefined) return { x: place.at[0], y: place.at[1], z: place.z ?? 0, climb: place.climb, heading: place.heading ?? 0, pose: "sit" };
  return restSpot(room, place.at, index, place.heading ?? null, "sit", size);
}

/**
 * A stroll: `n` free points around the room, each at least a metre from the one before, then back to `from`.
 * `rand` in [0, 1).
 */
export function strollPoints(room: RoomSpec, from: XY, rand: () => number, n = 3): XY[] {
  const obs = obstacles(room);
  const m = 0.3;
  const pts: XY[] = [];
  let prev = from;
  for (let k = 0; k < n; k++) {
    let best: XY | undefined;
    for (let tries = 0; tries < 20 && !best; tries++) {
      const q = freeSpot(room, [m + rand() * (room.size.length - 2 * m), m + rand() * (room.size.depth - 2 * m)], obs);
      if (Math.hypot(q[0] - prev[0], q[1] - prev[1]) >= 1) best = q;
    }
    if (!best) continue;
    pts.push(best);
    prev = best;
  }
  pts.push(from);
  return pts;
}

// ---------- steps and programs ----------

/** One step of a program: go to a place (its id) or do an order. */
export type Step = { go: string } | { act: ActId };

export const MAX_STEPS = 12;
/** «Repetir» stops after this long. */
export const REPEAT_MAX_MS = 30 * 60_000;
/** After the last order the resident waits this long before the states move it again. */
export const MANUAL_HOLD_MS = 10 * 60_000;

const ACT_IDS = ACTS.map((a) => a.id) as string[];

/** A program saved by this browser, checked (undefined when it is not one). */
export function parseProgram(v: unknown): { steps: Step[]; repeat: boolean } | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as { steps?: unknown; repeat?: unknown };
  if (!Array.isArray(o.steps)) return undefined;
  const steps = o.steps
    .filter((s): s is Step => !!s && typeof s === "object" && ((typeof (s as { go?: unknown }).go === "string" && !!(s as { go: string }).go) || ACT_IDS.includes((s as { act?: string }).act ?? "")))
    .map((s): Step => ("go" in s ? { go: s.go } : { act: s.act }))
    .slice(0, MAX_STEPS);
  return { steps, repeat: o.repeat === true };
}

/** What the card hands runStep: the resident in the scene. */
export interface ResidentDriver {
  /** where it is (or is walking to) */
  at(): Spot | undefined;
  /** the clips its own model brings */
  clips(): readonly string[];
  command(cmd: ResidentCommand): Promise<void>;
}

export interface StepContext {
  room: RoomSpec;
  places: readonly Place[];
  /** its number among the residents (residents side by side at a place) */
  index: number;
  /** its own model's size (Resident.size) */
  size?: number;
  rand: () => number;
  /** false once the program was stopped or replaced: what is left of the step is skipped */
  live: () => boolean;
}

/** Carries one step out; settles when the resident has done it. */
export async function runStep(step: Step, d: ResidentDriver, ctx: StepContext): Promise<void> {
  const wake = async () => {
    const a = d.at();
    if (a?.pose === "sleep") await d.command({ go: { ...a, pose: "sit" } });
  };
  if ("go" in step) {
    const place = ctx.places.find((p) => p.id === step.go);
    if (!place) return;
    await d.command({ sit: false });
    await wake();
    if (ctx.live()) await d.command({ go: placeSpot(place, ctx.room, ctx.index, ctx.size) });
    return;
  }
  const def = ACTS.find((a) => a.id === step.act);
  switch (step.act) {
    case "stroll": {
      await d.command({ sit: false });
      await wake();
      const from = d.at();
      if (!from) return;
      let prev: XY = [from.x, from.y];
      const pts = strollPoints(ctx.room, prev, ctx.rand);
      for (const [i, p] of pts.entries()) {
        if (!ctx.live()) return;
        const last = i === pts.length - 1;
        // back where it was (up on the sofa too), facing as before
        await d.command({ go: last ? { ...from, pose: "sit" } : { x: p[0], y: p[1], heading: Math.atan2(p[1] - prev[1], p[0] - prev[0]), pose: "sit" } });
        prev = p;
      }
      return;
    }
    case "spin":
      await wake();
      await d.command({ sit: false });
      if (ctx.live()) await d.command({ spin: 2 });
      return;
    case "sit":
      await wake();
      await d.command({ sit: true });
      if (ctx.live() && d.clips().includes("sit")) await d.command({ perform: "sit" });
      return;
    case "lie": {
      await d.command({ sit: false });
      const a = d.at();
      if (a && a.pose !== "sleep") await d.command({ go: { ...a, pose: "sleep" } });
      return;
    }
    case "up":
      await d.command({ sit: false });
      await wake();
      return;
    case "climb": {
      // up to the first place up high (the others are in «Ir a»)
      const place = ctx.places.find((p) => p.kind === "climb");
      if (!place) return;
      await d.command({ sit: false });
      await wake();
      if (ctx.live()) await d.command({ go: placeSpot(place, ctx.room, ctx.index, ctx.size) });
      return;
    }
    case "down": {
      // down its ladder, to the foot of it
      const a = d.at();
      const c = a?.climb !== undefined ? ctx.room.climbs?.[a.climb] : undefined;
      if (!c) return;
      await d.command({ sit: false });
      await wake();
      const [foot, next] = [c.path[0], c.path[1]];
      if (ctx.live()) await d.command({ go: { x: foot[0], y: foot[1], heading: Math.atan2(foot[1] - next[1], foot[0] - next[0]), pose: "sit" } });
      return;
    }
    default: {
      const clip = def?.clips?.find((c) => d.clips().includes(c));
      if (!clip) return;
      await wake();
      await d.command({ sit: false });
      if (ctx.live()) await d.command({ perform: clip, loops: LOOPS[step.act] ?? 1 });
    }
  }
}

const pause = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

/**
 * Runs programs one at a time: a new one (or stop()) ends the one running. `current` is the step running.
 */
export class ProgramRunner {
  private gen = 0;
  /** the step running (its index), undefined when none */
  current?: number;
  /** the steps of what runs now */
  steps?: Step[];

  get running(): boolean {
    return this.steps !== undefined;
  }

  /**
   * Runs `steps` (in a loop with `repeat`, until REPEAT_MAX_MS) with `exec`; a short pause between steps.
   * `onChange` after every step change. True when it ran to its end, false when stopped or replaced.
   */
  async run(steps: Step[], repeat: boolean, exec: (s: Step, live: () => boolean) => Promise<void>, onChange: () => void, o: { gapMs?: number; now?: () => number } = {}): Promise<boolean> {
    const g = ++this.gen;
    const live = () => g === this.gen;
    const now = o.now ?? Date.now;
    const gap = Math.max(1, o.gapMs ?? 350);
    const until = now() + REPEAT_MAX_MS;
    this.steps = steps;
    do {
      for (let i = 0; i < steps.length; i++) {
        if (!live()) return false;
        this.current = i;
        onChange();
        await exec(steps[i], live);
        if (!live()) return false;
        await pause(gap);
      }
    } while (repeat && steps.length && now() < until);
    if (!live()) return false;
    this.current = this.steps = undefined;
    onChange();
    return true;
  }

  stop() {
    this.gen++;
    this.current = this.steps = undefined;
  }
}
