/**
 * Three.js side of the residents (residents.ts): one pet model each, standing still at its spot until the
 * card gives it a new one; then a short walk there (a burst of frames) and still again. A resident whose own
 * model brings animations also fidgets at rest and breathes asleep: short bursts of frames, with a timer for
 * the next one (nothing is drawn in between). Without motion (Modo ahorro, reduced motion) it appears at the
 * new spot at once and holds still. Everything is freed by dispose().
 */
import { Group } from "three";
import { buildResidentPet, type ResidentModel3D } from "./resident-model";
import type { Resident, Spot, XY } from "./residents";
import { walkMs, walkPath } from "./residents";
import type { RoomSpec } from "./room";

interface Walk {
  path: XY[];
  lens: number[];
  total: number;
  start: number;
  ms: number;
  to: Spot;
}

interface Rig {
  r: Resident;
  pet: ResidentModel3D;
  at: Spot;
  walk?: Walk;
}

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
      this.object.remove(rig.pet.root);
      rig.pet.dispose();
      this.rigs.delete(id);
    }
    residents.forEach((r, i) => {
      if (this.rigs.has(r.id)) return;
      const pet = buildResidentPet(r, this.world, () => this.onChange());
      const at = spots[i];
      pet.place({ ...at, state: at.pose, gait: 0 });
      this.object.add(pet.root);
      this.rigs.set(r.id, { r, pet, at });
    });
  }

  /** Sends a resident to `to`: walking there (`animate`) or straight away. Returns true if anything changed. */
  go(id: string, to: Spot, animate: boolean, now: number): boolean {
    const rig = this.rigs.get(id);
    if (!rig) return false;
    const target = rig.walk?.to ?? rig.at;
    if (target.x === to.x && target.y === to.y && target.pose === to.pose && target.heading === to.heading) return false;
    const from = rig.walk ? this.posOf(rig, now) : rig.at;
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (!animate || dist < 0.05) {
      rig.walk = undefined;
      rig.at = to;
      rig.pet.place({ ...to, state: to.pose, gait: 0 });
      return true;
    }
    const path = walkPath(this.room, [from.x, from.y], [to.x, to.y]);
    const lens = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1]));
    rig.walk = { path, lens, total: lens.reduce((a, b) => a + b, 0), start: now, ms: walkMs(path), to };
    return true;
  }

  private posOf(rig: Rig, now: number): Spot {
    const w = rig.walk!;
    const k = smooth(Math.min(1, (now - w.start) / w.ms));
    let s = k * w.total;
    for (let i = 0; i < w.lens.length; i++) {
      if (s <= w.lens[i] || i === w.lens.length - 1) {
        const [a, b] = [w.path[i], w.path[i + 1]];
        const f = w.lens[i] ? Math.min(1, s / w.lens[i]) : 1;
        return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), pose: "sit" };
      }
      s -= w.lens[i];
    }
    return w.to;
  }

  /** Advances the walks and the animations (~30 fps). Keeps the loop alive only while something moves. */
  update(now: number): { draw: boolean; keep: boolean } {
    let active = false;
    for (const rig of this.rigs.values()) if (rig.walk || rig.pet.busy || (rig.pet.tick && (rig.pet.wakeAt ?? Infinity) <= now)) active = true;
    // a still animated model may still need its first pose (just loaded, motion switched)
    let posed = false;
    if (!active) {
      let busy = false;
      for (const rig of this.rigs.values()) {
        if (rig.pet.tick?.(now, this.motion)) posed = true;
        if (rig.pet.busy) busy = true; // it just started something (lying down, getting up)
      }
      if (!busy) this.arm(now);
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
          rig.pet.place({ ...w.to, state: w.to.pose, gait: 0 });
        } else {
          keep = true;
          const p = this.posOf(rig, now);
          rig.pet.place({ ...p, state: "walk", gait: ((now - w.start) / 1000) * 9 });
        }
      }
      rig.pet.tick?.(now, this.motion);
      if (rig.pet.busy) keep = true;
    }
    if (!keep) this.arm(now);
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

  /** Ends every walk at its destination (motion turned off). */
  settle(): boolean {
    let any = false;
    for (const rig of this.rigs.values()) {
      if (!rig.walk) continue;
      rig.at = rig.walk.to;
      rig.walk = undefined;
      rig.pet.place({ ...rig.at, state: rig.at.pose, gait: 0 });
      any = true;
    }
    return any;
  }

  get ids(): string[] {
    return [...this.rigs.keys()];
  }

  dispose() {
    this.disarm();
    for (const rig of this.rigs.values()) rig.pet.dispose();
    this.rigs.clear();
    this.object.clear();
  }
}
