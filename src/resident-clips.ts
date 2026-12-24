/**
 * A resident whose own model brings animations (`residents[].glb` with clips named walk, idle, wag, laugh, yawn,
 * look, cuddle (ears back, snuggling), hop, gas (only when told to), sit, lie_down, sleep; any of them may be missing). It walks with `walk`; at rest it holds a still pose and,
 * every few seconds, does one short thing (wags, laughs, yawns, sits a while, looks around); when the house
 * sleeps it lies down (`lie_down`) and sleeps (`sleep`), breathing now and then; it gets up playing `lie_down`
 * backwards. Frames are only needed while one of those plays: in between nothing is redrawn, and `wakeAt` says
 * when the next one is due. Without motion (Modo ahorro, reduced motion) it just holds the pose of its state.
 *
 * The resident's panel also gives orders: `perform` plays one clip now (once it is up), `setSitting` makes it
 * rest sitting (the still pose is the first frame of `sit`, and its only fidget is `sit` itself), and `acting`
 * stays true until an order, lying down or getting up has finished.
 *
 * Two more clips, `jump_up` and `jump_down` (each optional), are its leap onto a sofa and back down: in place, facing
 * as in `walk`, 0–0.3 of the clip getting ready, 0.3–0.7 in the air, 0.7–1 landing, first and last frame as `idle`.
 * The card moves it along the arc and shows the frame of each moment (`setLeap`); without the clip it stands still
 * in it and the card poses the whole model instead (leap.ts).
 */
import type { LeapAt } from "./leap";
import { AnimationMixer, LoopOnce, LoopRepeat, type AnimationAction, type AnimationClip, type Object3D } from "three";

export type ClipState = "rest" | "walk" | "sleep";

export const CLIP_NAMES = ["walk", "idle", "wag", "laugh", "yawn", "look", "cuddle", "hop", "gas", "sit", "lie_down", "sleep", "jump_up", "jump_down"] as const;

/** Tripo's quadruped walk steps slowly for a puppy crossing the room at the residents' pace: played this much faster. */
export const WALK_TIME_SCALE = 2.2;
/** Its paws stay put at this pace then (m/s): what `walk` is made for. The card shows the frame of the ground covered. */
export const WALK_SPEED = 0.55;
const FADE = 0.25;
/** Into a leap: it is crouching by then. */
const LEAP_FADE = 0.12;
/** Time running back, or further ahead than this (ms), is a seek (the video mode), not a slow frame. */
const SEEK_MS = 1000;

/** The short things it does at rest, and how often each comes up. */
const FIDGETS: { clip: string; weight: number; loops: number; holdMs?: [number, number] }[] = [
  { clip: "wag", weight: 3, loops: 2 },
  { clip: "idle", weight: 3, loops: 1 },
  { clip: "laugh", weight: 1.5, loops: 1 },
  { clip: "yawn", weight: 1.5, loops: 1 },
  { clip: "look", weight: 2, loops: 1 },
  { clip: "cuddle", weight: 1.2, loops: 1 },
  { clip: "hop", weight: 0.6, loops: 2 },
  { clip: "sit", weight: 2, loops: 1, holdMs: [6000, 11000] },
];

/** Picks a fidget among those the model has (`r` in [0,1)). */
export function pickFidget(has: (clip: string) => boolean, r: number): (typeof FIDGETS)[number] | undefined {
  const list = FIDGETS.filter((f) => has(f.clip));
  const total = list.reduce((s, f) => s + f.weight, 0);
  let x = r * total;
  for (const f of list) {
    if (x < f.weight) return f;
    x -= f.weight;
  }
  return list[list.length - 1];
}

/** Milliseconds until the next fidget (awake) or breath (asleep). */
export function restGapMs(state: "rest" | "sleep", r: number): number {
  return state === "rest" ? 5000 + r * 9000 : 12000 + r * 10000;
}

/** True when a loaded model has animations this module knows how to use. */
export function hasResidentClips(clips: AnimationClip[]): boolean {
  return clips.some((c) => (CLIP_NAMES as readonly string[]).includes(c.name));
}

type Phase =
  | { kind: "hold"; clip: string } // a still pose (paused at its first frame)
  | { kind: "play"; clip: string; until: number; then: "hold"; ordered?: boolean } // a fidget, a breath or an order
  | { kind: "walk" }
  | { kind: "leap"; clip: string } // a frame of the leap, given by the card
  | { kind: "lying"; until: number } // lie_down forwards
  | { kind: "rising"; until: number }; // lie_down backwards

export class ClipPlayer {
  private mixer: AnimationMixer;
  private actions = new Map<string, AnimationAction>();
  private current?: AnimationAction;
  private phase?: Phase;
  private target: ClipState = "rest";
  private next = 0; // ms: next fidget/breath
  private lastNow?: number;
  /** an order waiting to start (it starts once the resident is up and not walking) */
  private pending?: { clip: string; loops: number; ms?: number };
  private sitting = false;
  private leap?: LeapAt;
  private seeked = false;
  /** the ground covered (m) and how long its steps are (0 standing .. 1); without it `walk` just runs */
  private gait?: { walked: number; stride: number };
  /** what is showing, and what was when the fade under way began */
  private weights = new Map<AnimationAction, number>();
  private faded = new Map<AnimationAction, number>();
  private fadeStart = 0;
  private fadeMs = 0;
  private settled = true;

  constructor(
    root: Object3D,
    clips: AnimationClip[],
    private rand: () => number = Math.random,
  ) {
    this.mixer = new AnimationMixer(root);
    for (const c of clips) if ((CLIP_NAMES as readonly string[]).includes(c.name)) this.actions.set(c.name, this.mixer.clipAction(c));
  }

  has(clip: string): boolean {
    return this.actions.has(clip);
  }

  /** What the card wants: resting, walking or asleep. */
  setState(state: ClipState) {
    this.target = state;
  }

  /** Leaping: how far along it is; undefined when it is not. */
  setLeap(at: LeapAt | undefined) {
    this.leap = at;
  }

  /** Walking: the ground covered so far (m) and how long its steps are; undefined: `walk` runs on its own time. */
  setGait(walked: number | undefined, stride = 1) {
    this.gait = walked === undefined ? undefined : { walked, stride };
  }

  /** The model's own clip for a leap up or down. */
  leapClip(up: boolean): string | undefined {
    const name = up ? "jump_up" : "jump_down";
    return this.has(name) ? name : undefined;
  }

  /** How long it takes to get up (ms) if it is lying down now (what is left of it when it already is). */
  get riseMs(): number {
    const p = this.phase;
    if (p?.kind === "rising") return Math.max(0, p.until - (this.lastNow ?? 0));
    const a = this.actions.get("lie_down");
    if (!a || !this.lying) return 0;
    return (p?.kind === "lying" ? a.time : a.getClip().duration) * 1000;
  }

  /** Lying down or asleep, and able to get up. */
  private get lying(): boolean {
    const p = this.phase;
    const clip = (c: string) => c === "sleep" || c === "lie_down";
    return !!p && this.has("lie_down") && (p.kind === "lying" || ((p.kind === "hold" || p.kind === "play") && clip(p.clip)));
  }

  /**
   * An order: play `clip` now (`loops` times, or for `ms`), then back to the still pose. It waits while the
   * resident walks, is asleep (getting up first when the card wakes it) or lies down. False when the model
   * does not have that clip.
   */
  perform(clip: string, o: { loops?: number; ms?: number } = {}): boolean {
    if (!this.has(clip)) return false;
    this.pending = { clip, loops: o.loops ?? 1, ms: o.ms };
    return true;
  }

  /** Rest sitting (true) or standing (false). */
  setSitting(on: boolean) {
    if (this.sitting === on) return;
    this.sitting = on;
    // the new still pose on the next tick (lying down, it gets up first)
    if (this.phase?.kind === "hold" && this.target === "rest" && !this.lying) this.phase = undefined;
  }

  /** An order, lying down or getting up is under way (the panel waits for it before the next step). */
  get acting(): boolean {
    const k = this.phase?.kind;
    return !!this.pending || k === "lying" || k === "rising" || (k === "play" && !!(this.phase as { ordered?: boolean }).ordered);
  }

  /** Busy: a clip is running (frames wanted until it ends). */
  get busy(): boolean {
    const k = this.phase?.kind;
    return k === "walk" || k === "leap" || k === "play" || k === "lying" || k === "rising" || (this.lastNow ?? 0) < this.fadeEnd || !this.settled || (!!this.pending && this.target === "rest");
  }

  private fadeEnd = 0; // ms: a crossfade runs until then (frames wanted even towards a still pose)

  /** When (ms) the next fidget or breath is due, while holding a pose. */
  get wakeAt(): number | undefined {
    return this.phase?.kind === "hold" && this.target !== "walk" ? this.next : undefined;
  }

  private switchTo(name: string, o: { loop?: boolean; timeScale?: number; reverse?: boolean; paused?: boolean; fade?: number }): number {
    const a = this.actions.get(name);
    if (!a) return 0;
    this.changed = true;
    const clipLen = a.getClip().duration;
    if (a !== this.current) a.reset();
    a.enabled = true;
    a.setLoop(o.loop ? LoopRepeat : LoopOnce, Infinity);
    a.clampWhenFinished = true;
    a.timeScale = (o.reverse ? -1 : 1) * (o.timeScale ?? 1);
    // backwards from where it is, when it had not finished
    const from = a === this.current && o.reverse && a.time > 0 ? a.time : clipLen;
    a.time = o.reverse ? from : a === this.current ? a.time : 0;
    a.paused = !!o.paused;
    a.play();
    const fade = o.fade ?? FADE;
    this.fadeEnd = (this.lastNow ?? 0) + fade * 1000 + 50;
    this.faded = new Map(this.weights);
    this.fadeStart = this.lastNow ?? 0;
    this.fadeMs = this.weights.size ? fade * 1000 : 0;
    this.settled = false;
    this.current = a;
    return ((o.reverse ? from : clipLen) / Math.abs(a.timeScale || 1)) * 1000;
  }

  /** Shares the pose out among the clips: from what it was showing to its clip; walking, between it and standing. */
  private weigh(now: number) {
    const k = this.fadeMs > 0 ? Math.min(1, Math.max(0, (now - this.fadeStart) / this.fadeMs)) : 1;
    const goal = new Map<AnimationAction, number>();
    const idle = this.actions.get("idle");
    if (this.phase?.kind === "walk" && this.gait && this.current) {
      const a = this.current;
      const secs = a.getClip().duration;
      const t = (this.gait.walked * WALK_TIME_SCALE) / WALK_SPEED;
      a.paused = true;
      a.time = t - Math.floor(t / secs) * secs;
      goal.set(a, idle ? this.gait.stride : 1);
      if (idle) {
        if (!this.weights.has(idle)) idle.reset().play();
        idle.paused = true;
        idle.time *= 1 - k; // it may have been fidgeting
        goal.set(idle, 1 - this.gait.stride);
      }
    } else if (this.current) goal.set(this.current, 1);
    this.weights = new Map();
    for (const a of this.actions.values()) {
      const w = (this.faded.get(a) ?? 0) * (1 - k) + (goal.get(a) ?? 0) * k;
      if (w > 0 || goal.has(a)) {
        a.setEffectiveWeight(w);
        this.weights.set(a, w);
      } else a.stop();
    }
    if (k >= 1) this.faded.clear();
    this.settled = k >= 1;
  }

  /** The still pose of the target state (first frame of idle / sleep). */
  private hold(now: number, fade = FADE) {
    const clip = this.target === "sleep" ? (this.has("sleep") ? "sleep" : "lie_down") : this.sitting && this.has("sit") ? "sit" : this.has("idle") ? "idle" : "walk";
    if (this.target === "sleep" && !this.has("sleep")) {
      // no sleep clip: the last frame of lie_down
      this.switchTo(clip, { paused: true, fade });
      const a = this.actions.get(clip);
      if (a) a.time = a.getClip().duration;
    } else this.switchTo(clip, { paused: true, fade });
    this.phase = { kind: "hold", clip };
    this.next = now + restGapMs(this.target === "sleep" ? "sleep" : "rest", this.rand());
  }

  /**
   * Advances the animation to `now` (ms). `motion` false: the pose of the state, still. Returns true when the
   * model changed (a frame is wanted).
   */
  tick(now: number, motion: boolean): boolean {
    const dt = this.lastNow === undefined ? 0 : Math.min(0.1, Math.max(0, (now - this.lastNow) / 1000));
    this.seeked = this.lastNow !== undefined && (now < this.lastNow || now - this.lastNow > SEEK_MS);
    this.lastNow = now;
    if (this.seeked) this.fadeMs = 0;
    if (!motion) return this.still();
    this.changed = false;
    this.step(now);
    if (!this.busy && !this.changed) return false;
    this.weigh(now);
    this.mixer.update(dt);
    return true;
  }

  private changed = false;

  private stillKey?: string;
  private still(): boolean {
    this.pending = undefined; // no orders without motion: it just takes the pose
    const key = `${this.target === "sleep" ? "sleep" : "rest"}${this.sitting ? "-sit" : ""}`;
    if (this.stillKey === key && this.phase?.kind === "hold") return false;
    this.target = this.target === "sleep" ? "sleep" : "rest";
    this.hold(0, 0);
    this.stillKey = key;
    this.weigh(0);
    this.mixer.update(0);
    return true;
  }

  /** Only `a` plays, at full weight (no fade left from before). */
  private alone(a: AnimationAction | undefined) {
    for (const o of this.actions.values()) if (o !== a) o.stop();
    this.weights = new Map(a ? [[a, 1]] : []);
    this.faded.clear();
    this.fadeMs = 0;
    if (!a) this.current = undefined;
  }

  /** The frame of the leap it is at: of its own clip, or standing still when it has none for that way. */
  private leaping(at: LeapAt) {
    const own = this.leapClip(at.up);
    const clip = own ?? (this.has("idle") ? "idle" : "walk");
    if (!this.has(clip)) return;
    if (this.phase?.kind !== "leap" || this.phase.clip !== clip) {
      this.switchTo(clip, { paused: true, fade: this.seeked ? 0 : LEAP_FADE });
      this.phase = { kind: "leap", clip };
    }
    const a = this.actions.get(clip)!;
    if (this.seeked) this.alone(a);
    a.paused = true;
    if (own) a.time = at.k * a.getClip().duration;
  }

  private step(now: number) {
    this.stillKey = undefined;
    if (this.leap) return this.leaping(this.leap);
    // out of a leap: straight to what comes next when the time jumped, else fading into it
    const cut = this.phase?.kind === "leap" && this.seeked;
    if (this.phase?.kind === "leap") this.phase = undefined;
    if (cut) this.alone(undefined);
    const p = this.phase;
    const lyingClip = (c: string) => c === "sleep" || c === "lie_down";
    const asleep = !!p && ((p.kind === "hold" && lyingClip(p.clip)) || p.kind === "lying" || (p.kind === "play" && p.clip === "sleep"));
    // getting up first, whatever comes next
    if (this.target !== "sleep" && asleep && this.has("lie_down")) {
      const ms = this.switchTo("lie_down", { reverse: true });
      this.phase = { kind: "rising", until: now + ms };
      return;
    }
    if (p?.kind === "rising") {
      if (now < p.until) return;
      this.phase = undefined;
    }
    if (this.target === "walk") {
      if (this.phase?.kind !== "walk" && this.has("walk")) {
        this.switchTo("walk", { loop: true, timeScale: WALK_TIME_SCALE });
        this.phase = { kind: "walk" };
      } else if (!this.has("walk") && !this.phase) this.hold(now);
      return;
    }
    if (this.target === "sleep") {
      if (!asleep) {
        if (this.has("lie_down")) {
          const ms = this.switchTo("lie_down", {});
          this.phase = { kind: "lying", until: now + ms };
        } else this.hold(now);
        return;
      }
      if (p?.kind === "lying") {
        if (now >= p.until) this.hold(now, 0.4);
        return;
      }
      if (p?.kind === "play") {
        if (now >= p.until) this.hold(now, 0.6);
        return;
      }
      if (p?.kind === "hold" && now >= this.next && this.has("sleep")) {
        // one slow breath
        const ms = this.switchTo("sleep", { fade: 0.3 });
        this.phase = { kind: "play", clip: "sleep", until: now + ms - 300, then: "hold" };
      }
      return;
    }
    // rest: an order first, cutting a fidget short
    const order = this.pending;
    if (order && (!this.phase || this.phase.kind === "walk" || this.phase.kind === "hold" || (this.phase.kind === "play" && !this.phase.ordered))) {
      this.pending = undefined;
      const once = this.switchTo(order.clip, { loop: true, fade: order.clip === "sit" ? 0.5 : FADE });
      this.phase = { kind: "play", clip: order.clip, until: now + (order.ms ?? once * order.loops), then: "hold", ordered: true };
      return;
    }
    if (!this.phase || this.phase.kind === "walk") {
      this.hold(now);
      return;
    }
    if (this.phase.kind === "play") {
      if (now >= this.phase.until) this.hold(now, 0.4);
      return;
    }
    if (this.phase.kind === "hold" && now >= this.next) {
      // sitting, its only fidget is the sit loop (the others are standing clips)
      const f = pickFidget((c) => this.has(c) && (!this.sitting || c === "sit"), this.rand());
      if (!f) return void (this.next = now + restGapMs("rest", this.rand()));
      const once = this.switchTo(f.clip, { loop: true, fade: f.clip === "sit" ? 0.5 : FADE });
      const ms = f.holdMs ? f.holdMs[0] + this.rand() * (f.holdMs[1] - f.holdMs[0]) : once * f.loops;
      this.phase = { kind: "play", clip: f.clip, until: now + ms, then: "hold" };
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
