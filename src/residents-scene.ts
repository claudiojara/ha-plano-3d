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
 */
import { Group, Mesh, MeshBasicMaterial, SphereGeometry } from "three";
import type { PetPoseIn } from "./live-events";
import type { ResidentCommand } from "./resident-actions";
import { buildResidentPet, type ResidentModel3D } from "./resident-model";
import type { Resident, Spot } from "./residents";
import { GLB_SIZE, route, type XYZ } from "./residents";
import type { RoomSpec } from "./room";

/** A walk: through `pts` (room x, y and height z), each stretch taking `segMs[i]`; eased at both ends. */
interface Walk {
  pts: XYZ[];
  segMs: number[];
  start: number;
  ms: number;
  to: Spot;
}

interface Spin {
  start: number;
  ms: number;
  from: number;
  turns: number;
}

interface Rig {
  r: Resident;
  pet: ResidentModel3D;
  at: Spot;
  walk?: Walk;
  spin?: Spin;
  hit: Mesh;
  hitZ: number;
  /** orders waiting for the resident to finish what it is doing */
  waiters: (() => void)[];
}

export type { ResidentCommand };

/** The pick id of a resident's hit sphere, and back. */
export const residentPickId = (id: string) => `resident:${id}`;
export const residentOfPick = (pick: string | undefined): string | undefined => (pick?.startsWith("resident:") ? pick.slice(9) : undefined);

/** One turn in place takes this long (ms). */
export const SPIN_TURN_MS = 1100;

const smooth = (x: number) => x * x * (3 - 2 * x);

export class ResidentsLayer {
  readonly object = new Group();
  private rigs = new Map<string, Rig>();
  private last = 0;
  private motion = true;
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
      const at = spots[i];
      const radius = Math.max(0.18, (r.size ?? GLB_SIZE[r.model]) * 0.7);
      const hit = new Mesh(new SphereGeometry(radius, 12, 8), new MeshBasicMaterial({ visible: false }));
      hit.userData.entity = residentPickId(r.id);
      const rig: Rig = { r, pet, at, hit, hitZ: radius * 0.75, waiters: [] };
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
    rig.pet.place(p, t);
    rig.hit.position.set(...this.world(p.x, p.y, rig.hitZ + (p.z ?? 0)));
  }

  /** The residents' hit spheres (the scene raycasts them with the fixtures). */
  hits(): Mesh[] {
    return [...this.rigs.values()].map((r) => r.hit);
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
    if ("go" in cmd) this.go(id, cmd.go, animate, now);
    else if ("spin" in cmd) {
      if (animate && this.motion) {
        const { pitch: _p, ...at } = rig.walk ? this.posOf(rig, now) : { ...rig.at, pitch: 0 };
        rig.walk = undefined;
        rig.at = { ...at, pose: "sit" };
        rig.spin = { start: now, ms: SPIN_TURN_MS * cmd.spin, from: at.heading, turns: cmd.spin };
      }
    } else if ("perform" in cmd) rig.pet.perform?.(cmd.perform, { loops: cmd.loops, ms: cmd.ms });
    else rig.pet.setSitting?.(cmd.sit);
    const done = new Promise<void>((res) => rig.waiters.push(res));
    this.flush();
    return done;
  }

  private idle = (rig: Rig) => !rig.walk && !rig.spin && !rig.pet.acting;

  /** Settles the orders of every resident that has finished. */
  private flush() {
    for (const rig of this.rigs.values()) if (rig.waiters.length && this.idle(rig)) this.release(rig);
  }

  private release(rig: Rig) {
    const w = rig.waiters.splice(0);
    for (const res of w) res();
  }

  /** Sends a resident to `to`: walking there (`animate`) or straight away. Returns true if anything changed. */
  go(id: string, to: Spot, animate: boolean, now: number): boolean {
    const rig = this.rigs.get(id);
    if (!rig) return false;
    const target = rig.walk?.to ?? rig.at;
    if (target.x === to.x && target.y === to.y && target.pose === to.pose && target.heading === to.heading && target.climb === to.climb && (target.z ?? 0) === (to.z ?? 0)) return false;
    const { pitch: _p, ...from } = rig.walk ? this.posOf(rig, now) : { ...rig.at, pitch: 0 };
    rig.spin = undefined;
    const dist = Math.hypot(to.x - from.x, to.y - from.y, (to.z ?? 0) - (from.z ?? 0));
    if (!animate || (dist < 0.05 && from.climb === to.climb)) {
      rig.walk = undefined;
      rig.at = to;
      this.put(rig, { ...to, state: to.pose, gait: 0 });
      return true;
    }
    const { pts, segMs } = route(this.room, from, to);
    rig.walk = { pts, segMs, start: now, ms: Math.max(1, segMs.reduce((a, b) => a + b, 0)), to };
    return true;
  }

  private posOf(rig: Rig, now: number): Spot & { pitch: number } {
    const w = rig.walk!;
    let t = smooth(Math.min(1, (now - w.start) / w.ms)) * w.ms;
    let heading = rig.at.heading;
    for (let i = 0; i < w.segMs.length; i++) {
      const [a, b] = [w.pts[i], w.pts[i + 1]];
      const flat = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (flat > 1e-3) heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (t <= w.segMs[i] || i === w.segMs.length - 1) {
        const f = w.segMs[i] ? Math.min(1, t / w.segMs[i]) : 1;
        const z = a[2] + (b[2] - a[2]) * f;
        // nose up (or down) the ladder, a little less than the slope
        const pitch = Math.atan2(b[2] - a[2], Math.max(flat, 1e-3)) * 0.7;
        return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, heading, pose: "sit", pitch, ...(z > 1e-3 ? { z } : {}), ...(w.to.climb !== undefined && i >= w.segMs.length - 1 ? { climb: w.to.climb } : {}) };
      }
      t -= w.segMs[i];
    }
    return { ...w.to, pitch: 0 };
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
    if (now - this.last < 33) return { draw: false, keep: true };
    this.last = now;
    let keep = false;
    for (const rig of this.rigs.values()) {
      const w = rig.walk;
      if (w) {
        if (now - w.start >= w.ms) {
          rig.walk = undefined;
          rig.at = w.to;
          this.put(rig, { ...w.to, state: w.to.pose, gait: 0 });
        } else {
          keep = true;
          const p = this.posOf(rig, now);
          this.put(rig, { ...p, state: "walk", gait: ((now - w.start) / 1000) * 9 });
        }
      }
      const sp = rig.spin;
      if (sp) {
        const k = (now - sp.start) / sp.ms;
        if (k >= 1) {
          rig.spin = undefined;
          this.put(rig, { ...rig.at, state: rig.at.pose, gait: 0 });
        } else {
          keep = true;
          this.put(rig, { ...rig.at, heading: sp.from + smooth(k) * sp.turns * Math.PI * 2, state: "walk", gait: ((now - sp.start) / 1000) * 9 });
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
