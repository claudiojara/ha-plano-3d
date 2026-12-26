/**
 * Three.js side of the residents (residents.ts): one pet model each, standing still at its spot until the
 * card gives it a new one; then a short walk there (a burst of frames) and still again. A resident whose own
 * model brings animations also fidgets at rest and breathes asleep: short bursts of frames, with a timer for
 * the next one (nothing is drawn in between). Without motion (Modo ahorro, reduced motion) it appears at the
 * new spot at once and holds still. Everything is freed by dispose().
 *
 * Each resident has an invisible hit sphere that follows it (pick id `resident:<id>`, opens its panel), and takes
 * orders from that panel (`command`): walk somewhere, turn round in place, play a clip, sit. The promise each
 * order returns settles when the resident has finished it, so a program runs its steps one after the other.
 *
 * Several residents keep out of each other's way (resident-company.ts); one on its own just goes.
 */
import { Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from "three";
import type { PetPoseIn } from "./live-events";
import type { Other } from "./close-up";
import type { PickResident } from "./picking";
import { WatchLight } from "./watch-light";
import type { ResidentCommand } from "./resident-actions";
import { buildResidentPet, type ResidentModel3D } from "./resident-model";
import { asideSpot, isFull, meets, plan, settleSpot, trackOf, type Track } from "./resident-company";
import { TURN_GAIT, turnOf } from "./resident-motion";
import type { Resident, Route, Spot } from "./residents";
import { afterLeap, GLB_SIZE, landing, route, walkAt } from "./residents";
import type { RoomSpec } from "./room";

/** A walk along a route (walkAt), from `start`. */
interface Walk extends Route {
  start: number;
  ms: number;
  to: Spot;
  /** in company: it stays as it is until then, for somebody else to pass (ms) */
  leave?: number;
  /** it was resting when it set out */
  rested: boolean;
  /** turn round this many times once there */
  spin?: number;
  /** its gait when it set out (m): the steps go on where they were */
  gait0: number;
}

interface Spin {
  start: number;
  ms: number;
  from: number;
  turns: number;
  gait0: number;
}

interface Rig {
  r: Resident;
  pet: ResidentModel3D;
  at: Spot;
  walk?: Walk;
  spin?: Spin;
  hit: Mesh;
  hitZ: number;
  /** its gait so far (m) */
  gait: number;
  /** orders waiting for the resident to finish what it is doing */
  waiters: (() => void)[];
  /** the way it looks now (rad, room x/y) */
  heading: number;
  /** the soft light of «Ver de cerca» */
  soft: WatchLight;
}

/** Where a resident is, for the camera that looks at it closely (close-up.ts): world coordinates. */
export interface ResidentFocus {
  body: [number, number, number];
  face: [number, number, number];
  /** the way its face looks (rad, from world +x towards +z): not always the way its body points, curled up or looking round */
  gaze: number;
  /** it is not on its way anywhere nor turning round */
  settled: boolean;
  /** its longest side (m) */
  size: number;
  /** on its way: where its body will be 0.4 and 0.8 s from now */
  ahead: [number, number, number][];
}

export type { ResidentCommand };

/** The pick id of a resident's hit sphere, and back. */
export const residentPickId = (id: string) => `resident:${id}`;
export const residentOfPick = (pick: string | undefined): string | undefined => (pick?.startsWith("resident:") ? pick.slice(9) : undefined);

/** Half its length, half its width and its height, as parts of its longest side. */
const LONG = 0.46;
const WIDE = 0.24;
const TALL = 0.9;

/** How far ahead of a resident on its way the camera looks (ms). */
const AHEAD_MS = [400, 800];
/** One turn in place takes this long (ms). */
export const SPIN_TURN_MS = 1100;
/** How often it looks whether there is room to turn round (ms). */
const SPIN_WAIT_MS = 120;

const smooth = (x: number) => x * x * (3 - 2 * x);

/** A built-in pet gets up and sits down over this long (ms) instead of at once. */
const SIT_MS = 220;

/** Told to face this little elsewhere (rad) where it already is, it does not bother to step. */
const SAME_WAY = 0.02;
/** Turning round, its steps are this long. */
const SPIN_STRIDE = 0.5;

/** How far a turn round has gone at `now` (rad). */
const turnedAt = (s: Spin, now: number) => smooth(Math.min(1, Math.max(0, now - s.start) / s.ms)) * s.turns * Math.PI * 2;

/** A resident's longest side (m). */
const sizeOf = (r: Resident) => r.size ?? GLB_SIZE[r.model];

const HEAD = new Vector3();
const GAZE = new Vector3();
/** A face that looks up or down more than this (the level part of the way it looks) tells little: the body does. */
const LEVEL = 0.35;

export class ResidentsLayer {
  readonly object = new Group();
  private rigs = new Map<string, Rig>();
  private last = 0;
  private motion = true;
  /** looked at closely: it moves on every frame, not on every other one */
  private fine = false;
  private timer?: ReturnType<typeof setTimeout>;
  private timerAt = Infinity;
  /** the video mode jumps its clock (back too): the next tick is not held back by the ~30 fps throttle */
  resetThrottle() {
    this.last = -Infinity;
  }

  /** `onChange`: something changed outside a frame (an own model finished loading) and wants one drawn */
  constructor(
    private room: RoomSpec,
    private onChange: () => void = () => {},
  ) {}

  private world = (x: number, y: number, z: number): [number, number, number] => [x - this.room.size.length / 2, z, y - this.room.size.depth / 2];

  /** Motion on/off (Modo ahorro, reduced motion): off, animated residents hold the pose of their state. */
  setMotion(on: boolean) {
    if (this.motion === on) return;
    this.motion = on;
    this.onChange();
  }

  /** The residents to show (rebuilt only when the list changes); each starts at `spots[i]`. */
  set(residents: Resident[], spots: Spot[]) {
    const key = (r: Resident) => JSON.stringify(r);
    const want = new Map(residents.map((r) => [r.id, r]));
    for (const [id, rig] of this.rigs) {
      if (want.has(id) && key(want.get(id)!) === key(rig.r)) continue;
      this.drop(rig);
      this.rigs.delete(id);
    }
    residents.forEach((r, i) => {
      if (this.rigs.has(r.id)) return;
      const pet = buildResidentPet(r, this.world, () => this.onChange());
      const at = settleSpot(this.room, sizeOf(r), spots[i], this.tracks());
      // a finger's target round the body; the head and the tail are picked by the model itself (picking.ts)
      const radius = Math.max(0.2, sizeOf(r) * 0.55);
      const hit = new Mesh(new SphereGeometry(radius, 12, 8), new MeshBasicMaterial({ visible: false }));
      hit.userData.entity = residentPickId(r.id);
      const rig: Rig = { r, pet, at, hit, hitZ: radius * 0.75, gait: 0, waiters: [], heading: at.heading, soft: new WatchLight() };
      pet.softLight?.(rig.soft.uniform);
      this.put(rig, { ...at, state: at.pose, gait: 0 });
      this.object.add(pet.root, hit);
      this.rigs.set(r.id, rig);
    });
  }

  private drop(rig: Rig) {
    this.object.remove(rig.pet.root, rig.hit);
    rig.pet.dispose();
    rig.hit.geometry.dispose();
    (rig.hit.material as MeshBasicMaterial).dispose();
    this.release(rig);
  }

  /** Places the model and its hit sphere. */
  private put(rig: Rig, p: PetPoseIn, t?: number) {
    if (p.walked !== undefined) rig.gait = p.walked;
    rig.heading = p.heading;
    rig.pet.place(p, t);
    rig.hit.position.set(...this.world(p.x, p.y, rig.hitZ + (p.z ?? 0)));
  }

  /** What a tap may land on: each resident's hit sphere and its model (see picking.ts). */
  targets(): PickResident[] {
    return [...this.rigs.values()].map((r) => ({ hit: r.hit, body: r.pet.root, reach: sizeOf(r.r) + 0.1 }));
  }

  /** «Ver de cerca»: on, walks and clips move at the full frame rate. */
  setFine(on: boolean) {
    this.fine = on;
  }

  /**
   * The soft light of «Ver de cerca» for this frame: `level` for the one looked at, and out for whoever had it.
   * `still`: at once. True while it is changing.
   */
  watch(id: string | undefined, level: number, dt: number, still = false): boolean {
    let more = false;
    for (const [k, r] of this.rigs) if (r.soft.step(k === id ? level : 0, dt, still)) more = true;
    return more;
  }

  /** How much of it a resident has now (0..1). */
  softLight(id: string): number {
    return this.rigs.get(id)?.soft.level ?? 0;
  }

  /** The others, as they stand in the way of a camera that looks at `id`. */
  others(id: string): Other[] {
    const out: Other[] = [];
    for (const [k, rig] of this.rigs) {
      if (k === id) continue;
      const size = sizeOf(rig.r);
      const { x, y, z } = rig.hit.position;
      const [c, s] = [Math.cos(rig.heading), Math.sin(rig.heading)];
      const [l, w] = [(LONG / 3) * size, WIDE * size];
      const [hx, hz] = [Math.abs(c) * l + Math.abs(s) * w, Math.abs(s) * l + Math.abs(c) * w];
      const floor = y - rig.hitZ;
      const boxes = [-2, 0, 2].map((i) => [x + c * l * i - hx, floor, z + s * l * i - hz, x + c * l * i + hx, floor + size * TALL, z + s * l * i + hz] as const);
      out.push({ id: k, boxes, settled: !rig.walk && !rig.spin });
    }
    return out;
  }

  /** Where its body and its face are at this moment (undefined: no such resident). */
  focus(id: string): ResidentFocus | undefined {
    const rig = this.rigs.get(id);
    if (!rig) return undefined;
    const size = sizeOf(rig.r);
    const { x, y, z } = rig.hit.position;
    const head = rig.pet.head?.(HEAD, GAZE);
    // a model that cannot tell where its head is: ahead of the body and a little higher
    const face: ResidentFocus["face"] = head ? [head.x, head.y, head.z] : [x + Math.cos(rig.heading) * size * 0.3, y + size * 0.15, z + Math.sin(rig.heading) * size * 0.3];
    const w = rig.walk;
    const ahead = w
      ? AHEAD_MS.map((ms) => {
          const p = walkAt(w, Math.min(w.ms, Math.max(0, this.last + ms - w.start)));
          return this.world(p.x, p.y, rig.hitZ + (p.z ?? 0));
        })
      : [];
    const gaze = head && Math.hypot(GAZE.x, GAZE.z) > LEVEL ? Math.atan2(GAZE.z, GAZE.x) : rig.heading;
    return { body: [x, y, z], face, gaze, settled: !rig.walk && !rig.spin, size, ahead };
  }

  /** Where a resident is (or is walking to), and the clips its own model brings. */
  info(id: string): { at: Spot; clips: string[] } | undefined {
    const rig = this.rigs.get(id);
    return rig && { at: rig.walk?.to ?? rig.at, clips: rig.pet.clips ?? [] };
  }

  /**
   * An order from the panel; the promise settles when the resident has done it (at once without motion, or when
   * it is removed). `animate` false: it walks nowhere (it appears there) and does not turn round.
   */
  command(id: string, cmd: ResidentCommand, animate: boolean, now: number): Promise<void> {
    const rig = this.rigs.get(id);
    if (!rig) return Promise.resolve();
    if ("go" in cmd) this.go(id, cmd.go, animate, now, true);
    else if ("spin" in cmd) {
      if (animate && this.motion) {
        const w = rig.walk;
        const p = w && walkAt(w, now - w.start);
        if (w && p?.leap) {
          // it finishes its leap first
          const to = landing(w, p.seg);
          rig.walk = { ...this.timed(afterLeap(this.room, w, p.seg, to)), start: w.start, to, rested: w.rested, gait0: w.gait0, spin: cmd.spin };
        } else {
          rig.at = { ...this.spotOf(rig, now), pose: "sit" };
          rig.walk = undefined;
          this.spin(id, rig, cmd.spin, now);
        }
        this.giveWay(id, now);
      }
    } else if ("perform" in cmd) rig.pet.perform?.(cmd.perform, { loops: cmd.loops, ms: cmd.ms });
    else rig.pet.setSitting?.(cmd.sit);
    const done = new Promise<void>((res) => rig.waiters.push(res));
    this.flush();
    return done;
  }

  /** Turns round on the spot; in company, once the ones beside it leave it room (or at once when they never do). */
  private spin(id: string, rig: Rig, turns: number, now: number) {
    const start = now + (rig.pet.riseMs ?? 0);
    const others = this.tracks(id);
    const free = Math.max(now, ...others.map((o) => o.end));
    const from = (wait: number): Spin => ({ start: start + wait, ms: SPIN_TURN_MS * turns, from: rig.at.heading, turns, gait0: rig.gait });
    rig.spin = from(0);
    for (let wait = 0; now + wait <= free + SPIN_WAIT_MS; wait += SPIN_WAIT_MS) {
      rig.spin = from(wait);
      if (!meets(this.trackOf(rig), others, now, 1)) return;
    }
    rig.spin = from(0);
  }

  private timed = (way: Route) => ({ ...way, ms: Math.max(1, way.at[way.segMs.length]) });

  private idle = (rig: Rig) => !rig.walk && !rig.spin && !rig.pet.acting;

  /** Settles the orders of every resident that has finished. */
  private flush() {
    for (const rig of this.rigs.values()) if (rig.waiters.length && this.idle(rig)) this.release(rig);
  }

  private release(rig: Rig) {
    const w = rig.waiters.splice(0);
    for (const res of w) res();
  }

  /** Where the others will be at every moment. */
  private tracks(but?: string): Track[] {
    return [...this.rigs].filter(([id]) => id !== but).map(([, rig]) => this.trackOf(rig));
  }

  private trackOf(rig: Rig): Track {
    const { walk: w, spin: s } = rig;
    return trackOf(sizeOf(rig.r), rig.at, w && { way: w, start: w.start, to: w.to }, s && { end: s.start + s.ms, heading: (t) => s.from + turnedAt(s, t) });
  }

  /**
   * Sends a resident to `to`: walking there (`animate`) or straight away; in company, beside whoever is there already.
   * `ordered`: from its panel (a full place up high is made room in). Returns true if anything changed.
   */
  go(id: string, to: Spot, animate: boolean, now: number, ordered = false): boolean {
    const rig = this.rigs.get(id);
    if (!rig) return false;
    const target = rig.walk?.to ?? rig.at;
    if (target.x === to.x && target.y === to.y && target.pose === to.pose && target.heading === to.heading && target.climb === to.climb && (target.z ?? 0) === (to.z ?? 0)) return false;
    if (this.rigs.size > 1) return this.goInCompany(id, rig, to, animate, now, ordered);
    const w = rig.walk;
    const p = w && walkAt(w, now - w.start);
    if (animate && w && p?.leap) {
      rig.walk = { ...this.timed(afterLeap(this.room, w, p.seg, to)), start: w.start, to, rested: w.rested, gait0: w.gait0 };
      return true;
    }
    const from = this.spotOf(rig, now);
    rig.spin = undefined;
    const dist = Math.hypot(to.x - from.x, to.y - from.y, (to.z ?? 0) - (from.z ?? 0));
    if (!animate || (dist < 0.05 && from.climb === to.climb && Math.abs(turnOf(from.heading, to.heading)) < SAME_WAY)) {
      rig.walk = undefined;
      rig.at = to;
      this.put(rig, { ...to, state: to.pose, gait: 0 });
      return true;
    }
    const way = this.timed(route(this.room, from, to));
    // lying down, it gets up first
    rig.walk = { ...way, start: now + (rig.pet.riseMs ?? 0), to, rested: !w, gait0: rig.gait };
    return true;
  }

  private goInCompany(id: string, rig: Rig, to: Spot, animate: boolean, now: number, ordered: boolean): boolean {
    // still waiting for its turn: it has not left yet
    if (rig.walk?.rested && now <= (rig.walk.leave ?? 0)) rig.walk = undefined;
    const size = sizeOf(rig.r);
    const from = this.spotOf(rig, now);
    const leaps = animate && !!this.leapOf(rig, now);
    const here = (s: Spot) => !leaps && Math.hypot(s.x - from.x, s.y - from.y, (s.z ?? 0) - (from.z ?? 0)) < 0.05 && s.climb === from.climb && Math.abs(turnOf(from.heading, s.heading)) < SAME_WAY;
    const appear = (s: Spot) => {
      rig.walk = rig.spin = undefined;
      rig.at = s;
      this.put(rig, { ...s, state: s.pose, gait: 0 });
      this.giveWay(id, now);
      return true;
    };
    if (here(to)) return appear(to);
    if (ordered && isFull(this.room, size, from, to, this.tracks(id)))
      for (const [other, o] of this.rigs) {
        // whoever is up there steps aside
        const end = o.walk?.to ?? o.at;
        if (other === id || end.climb !== to.climb) continue;
        this.go(other, asideSpot(this.room, sizeOf(o.r), size, to, this.tracks(other)), animate, now);
      }
    if (!animate) return appear(settleSpot(this.room, size, to, this.tracks(id)));
    const was = [rig.walk, rig.at] as const;
    if (!this.setOut(id, rig, to, now)) return appear({ ...rig.at, heading: to.heading, pose: to.pose });
    this.giveWay(id, now);
    const touches = () => meets(this.trackOf(rig), this.tracks(id), now);
    const before = touches();
    if (before) {
      // now that the others have made way, there may be a better one
      const first = [rig.walk, rig.at] as const;
      [rig.walk, rig.at] = was;
      if (!this.setOut(id, rig, to, now) || touches() >= before) [rig.walk, rig.at] = first;
    }
    return true;
  }

  /** The leap it is in the middle of, if any. */
  private leapOf(rig: Rig, now: number) {
    const w = rig.walk;
    const p = w && now >= w.start ? walkAt(w, now - w.start) : undefined;
    return w && p?.leap ? { way: w as Route, seg: p.seg, start: w.start } : undefined;
  }

  /** Plans its way to `to` and sets out; false when that turns out to be where it already rests. */
  private setOut(id: string, rig: Rig, to: Spot, now: number): boolean {
    const w = rig.walk;
    const leaping = this.leapOf(rig, now);
    const from = this.spotOf(rig, now);
    const p = plan({ room: this.room, size: sizeOf(rig.r), from, to, now, rise: rig.pet.riseMs ?? 0, others: this.tracks(id), leaping });
    rig.spin = undefined;
    if (!leaping && Math.hypot(p.to.x - from.x, p.to.y - from.y) < 0.05 && p.to.climb === from.climb && Math.abs(turnOf(from.heading, p.to.heading)) < SAME_WAY) {
      rig.walk = undefined;
      rig.at = from;
      return false;
    }
    if (w && !leaping) rig.at = from; // it stands there until it goes on
    rig.walk = { ...this.timed(p.way), start: p.start, leave: p.leave, to: p.to, rested: leaping ? w!.rested : !w, gait0: leaping ? w!.gait0 : rig.gait };
    return true;
  }

  /** After a change to `id`: whoever is on its way and would now get into somebody looks for another way there. */
  private giveWay(id: string, now: number) {
    for (const [other, rig] of this.rigs) {
      const w = rig.walk;
      if (other === id || !w) continue;
      const others = this.tracks(other);
      const before = meets(this.trackOf(rig), others, now);
      if (!before) continue;
      const at = rig.at;
      if (w.rested && now <= (w.leave ?? 0)) rig.walk = undefined;
      if (!this.setOut(other, rig, w.to, now)) {
        rig.at = { ...rig.at, heading: w.to.heading, pose: w.to.pose };
        this.put(rig, { ...rig.at, state: rig.at.pose, gait: 0 });
      } else if (meets(this.trackOf(rig), others, now) >= before) [rig.walk, rig.at] = [w, at];
      else if (w.spin) rig.walk!.spin = w.spin;
    }
  }

  /** Where it is now, on its way or at rest. */
  private spotOf(rig: Rig, now: number): Spot {
    const w = rig.walk;
    if (!w) return rig.at;
    const p = walkAt(w, now - w.start);
    return { x: p.x, y: p.y, heading: p.heading, pose: "sit", ...(p.z > 1e-3 ? { z: p.z } : {}), ...(p.climb !== undefined ? { climb: p.climb } : {}), ...(p.speed > 0.05 && now > w.start ? { speed: p.speed } : {}) };
  }

  /** How it looks now, on its way. */
  private poseOf(rig: Rig, now: number): PetPoseIn {
    const w = rig.walk!;
    const ms = now - w.start;
    // in company it may have to wait first: as it was, or standing where it stopped
    if (now < (w.leave ?? 0)) return { ...rig.at, state: w.rested ? rig.at.pose : "sit", gait: 0, ...(w.rested ? {} : { sitting: 0 }) };
    const { x, y, z, heading, pitch, leap, stride, ahead, twist, gait } = walkAt(w, ms);
    const near = (d: number) => 1 - smooth(Math.min(1, Math.max(0, d / SIT_MS)));
    return { x, y, z, heading, pitch, state: "walk", gait: 0, walked: w.gait0 + gait, stride, ahead, twist, leap, sitting: Math.max(w.rested && rig.at.pose === "sit" ? near(ms) : 0, w.to.pose === "sit" && !w.spin ? near(w.ms - ms) : 0) };
  }

  /** Advances the walks and the animations (~30 fps). Keeps the loop alive only while something moves. */
  update(now: number): { draw: boolean; keep: boolean } {
    let active = false;
    for (const rig of this.rigs.values()) if (rig.walk || rig.spin || rig.pet.busy || rig.pet.acting || (rig.pet.tick && (rig.pet.wakeAt ?? Infinity) <= now)) active = true;
    // a still animated model may still need its first pose (just loaded, motion switched)
    let posed = false;
    if (!active) {
      let busy = false;
      for (const rig of this.rigs.values()) {
        if (rig.pet.tick?.(now, this.motion)) posed = true;
        if (rig.pet.busy) busy = true; // it just started something (lying down, getting up)
      }
      if (!busy) this.arm(now);
      this.flush();
      return { draw: posed, keep: busy };
    }
    if (now - this.last < (this.fine ? 1 : 33)) return { draw: false, keep: true };
    this.last = now;
    let keep = false;
    for (const [id, rig] of this.rigs) {
      const w = rig.walk;
      if (w) {
        if (now - w.start >= w.ms) {
          rig.walk = undefined;
          rig.at = w.to;
          this.put(rig, { ...w.to, state: w.to.pose, gait: 0 });
          if (w.spin) this.spin(id, rig, w.spin, now);
        } else {
          keep = true;
          this.put(rig, this.poseOf(rig, now));
        }
      }
      const sp = rig.spin;
      if (sp) {
        const k = Math.max(0, now - sp.start) / sp.ms;
        if (k >= 1) {
          rig.spin = undefined;
          this.put(rig, { ...rig.at, state: rig.at.pose, gait: 0 });
        } else {
          keep = true;
          const turned = turnedAt(sp, now);
          const ends = smooth(Math.min(1, Math.min(k, 1 - k) * 10 * sp.turns));
          this.put(rig, { ...rig.at, heading: sp.from + turned, state: "walk", gait: 0, walked: sp.gait0 + (turned * TURN_GAIT) / SPIN_STRIDE, stride: SPIN_STRIDE * ends, ahead: 0, twist: (SPIN_STRIDE / TURN_GAIT) * ends });
        }
      }
      rig.pet.tick?.(now, this.motion);
      if (rig.pet.busy || rig.pet.acting) keep = true;
    }
    if (!keep) this.arm(now);
    this.flush();
    return { draw: true, keep };
  }

  /** A timer for the next fidget or breath of a still animated resident (asks the scene for a frame then). */
  private arm(now: number) {
    if (!this.motion) return this.disarm();
    let at = Infinity;
    for (const rig of this.rigs.values()) at = Math.min(at, rig.pet.wakeAt ?? Infinity);
    if (at === Infinity) return this.disarm();
    if (this.timer && this.timerAt <= at) return;
    this.disarm();
    this.timerAt = at;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.timerAt = Infinity;
      this.onChange();
    }, Math.max(0, at - now) + 5);
  }

  private disarm() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.timerAt = Infinity;
  }

  /** Ends every walk at its destination and every turn round (motion turned off). */
  settle(): boolean {
    let any = false;
    for (const rig of this.rigs.values()) {
      if (!rig.walk && !rig.spin) continue;
      if (rig.walk) rig.at = rig.walk.to;
      rig.walk = undefined;
      rig.spin = undefined;
      this.put(rig, { ...rig.at, state: rig.at.pose, gait: 0 });
      any = true;
    }
    this.flush();
    return any;
  }

  get ids(): string[] {
    return [...this.rigs.keys()];
  }

  dispose() {
    this.disarm();
    for (const rig of this.rigs.values()) this.drop(rig);
    this.rigs.clear();
    this.object.clear();
  }
}
