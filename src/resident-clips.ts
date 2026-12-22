/**
 * A resident whose own model brings animations (`residents[].glb` with clips named walk, idle, wag, laugh, yawn,
 * look, cuddle (ears back, snuggling), hop, sit, lie_down, sleep; any of them may be missing). It walks with `walk`; at rest it holds a still pose and,
 * every few seconds, does one short thing (wags, laughs, yawns, sits a while, looks around); when the house
 * sleeps it lies down (`lie_down`) and sleeps (`sleep`), breathing now and then; it gets up playing `lie_down`
 * backwards. Frames are only needed while one of those plays: in between nothing is redrawn, and `wakeAt` says
 * when the next one is due. Without motion (Modo ahorro, reduced motion) it just holds the pose of its state.
 *
 * The resident's panel also gives orders: `perform` plays one clip now (once it is up), `setSitting` makes it
 * rest sitting (the still pose is the first frame of `sit`, and its only fidget is `sit` itself), and `acting`
 * stays true until an order, lying down or getting up has finished.
 */
import { AnimationMixer, LoopOnce, LoopRepeat, type AnimationAction, type AnimationClip, type Object3D } from "three";

export type ClipState = "rest" | "walk" | "sleep";

export const CLIP_NAMES = ["walk", "idle", "wag", "laugh", "yawn", "look", "cuddle", "hop", "sit", "lie_down", "sleep"] as const;

/** Tripo's quadruped walk steps slowly for a puppy crossing the room at the residents' pace: played this much faster. */
export const WALK_TIME_SCALE = 2.2;
const FADE = 0.25;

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
  private legsStill = false;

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

  /** Walking, its legs hold still (true) while it leaps, then go on (false). */
  setStill(on: boolean) {
    this.legsStill = on;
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
    if (this.phase?.kind === "hold" && this.target === "rest") this.phase = undefined; // the new still pose on the next tick
  }

  /** An order, lying down or getting up is under way (the panel waits for it before the next step). */
  get acting(): boolean {
    const k = this.phase?.kind;
    return !!this.pending || k === "lying" || k === "rising" || (k === "play" && !!(this.phase as { ordered?: boolean }).ordered);
  }

  /** Busy: a clip is running (frames wanted until it ends). */
  get busy(): boolean {
    const k = this.phase?.kind;
    return k === "walk" || k === "play" || k === "lying" || k === "rising" || (this.lastNow ?? 0) < this.fadeEnd || (!!this.pending && this.target === "rest");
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
    a.time = o.reverse ? clipLen : a === this.current ? a.time : 0;
    a.paused = !!o.paused;
    a.setEffectiveWeight(1);
    a.play();
    const fade = o.fade ?? FADE;
    this.fadeEnd = (this.lastNow ?? 0) + fade * 1000 + 50;
    if (this.current && this.current !== a) {
      if (fade > 0) this.current.crossFadeTo(a, fade, false);
      else this.current.stop();
    }
    this.current = a;
    return (clipLen / Math.abs(a.timeScale || 1)) * 1000;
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
    this.lastNow = now;
    if (!motion) return this.still();
    this.changed = false;
    this.step(now);
    if (!this.busy && !this.changed) return false;
    if (this.phase?.kind === "walk" && this.current) this.current.timeScale = this.legsStill ? 0 : WALK_TIME_SCALE;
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
    this.mixer.update(0);
    return true;
  }

  private step(now: number) {
    this.stillKey = undefined;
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
