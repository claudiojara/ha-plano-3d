import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { LEAP_LAND, LEAP_TAKE_OFF, leapPose, leapRoot } from "../src/leap";
import { buildPet, type PetPoseIn } from "../src/live-events";
import { ResidentsLayer } from "../src/residents-scene";
import { route, walkAt } from "../src/residents";
import { GENERIC_ROOM } from "../src/room-config";

const ROOM = { ...GENERIC_ROOM, climbs: [{ name: "Sofa", jump: true as const, path: [[1, 1, 0], [1, 1.9, 0.52]] as [number, number, number][], heading: -Math.PI / 2 }] };
const FLOOR = { x: 2, y: 1, heading: 0, pose: "sit" as const };
const TOP = { x: 1, y: 1.9, z: 0.52, climb: 0, heading: -Math.PI / 2, pose: "sit" as const };

describe("the leap of a model without leap clips", () => {
  it("starts and ends standing, and has no jerk in between", () => {
    for (const up of [true, false]) {
      for (const k of [0, 1]) for (const v of Object.values(leapPose({ k, up }))) expect(Math.abs(v)).toBeLessThan(0.51);
      expect(leapPose({ k: 0, up })).toMatchObject({ front: 0, back: 0, bendFront: 0, bendBack: 0, pitch: 0 });
      expect(leapPose({ k: 1, up })).toMatchObject({ front: 0, back: 0, bendFront: 0, bendBack: 0, pitch: 0 });
      let a = leapPose({ k: 0, up });
      for (let k = 0.005; k <= 1; k += 0.005) {
        const b = leapPose({ k, up });
        for (const f of ["front", "back", "bendFront", "bendBack", "pitch"] as const) expect(Math.abs(b[f] - a[f])).toBeLessThan(0.16);
        a = b;
      }
    }
  });

  it("crouches, pushes off with the hind legs while the front ones reach, and gives way on landing", () => {
    const crouch = leapPose({ k: 0.18, up: true });
    expect(crouch.bendBack).toBeGreaterThan(0.6);
    const off = leapPose({ k: LEAP_TAKE_OFF, up: true });
    expect(off.pitch).toBeGreaterThan(0.25);
    expect(off.back).toBeGreaterThan(0.5); // paws behind, pushing
    expect(off.front).toBeLessThan(-0.4); // paws ahead, reaching
    expect(leapPose({ k: LEAP_LAND + 0.1, up: true }).bendFront).toBeGreaterThan(0.3);
    expect(leapPose({ k: 0.66, up: false }).pitch).toBeLessThan(-0.2); // down: front paws first
  });

  it("pitches about the paws it stands on: they stay where they are", () => {
    const { forward, lift } = leapRoot(0.4, -0.1);
    // the hind paw, 0.1 m behind the middle, nose up by 0.4
    expect(forward - 0.1 * Math.cos(0.4)).toBeCloseTo(-0.1);
    expect(lift - 0.1 * Math.sin(0.4)).toBeCloseTo(0);
  });
});

describe("the built-in pets leaping", () => {
  const world = (x: number, y: number, z: number): [number, number, number] => [x, z, y];
  const at = (p: Partial<PetPoseIn>) => {
    const pet = buildPet("cat", world);
    pet.place({ x: 0, y: 0, heading: Math.PI / 2, state: "walk", gait: 0, ...p });
    pet.root.updateMatrixWorld(true);
    return new Box3().setFromObject(pet.root, true);
  };
  const height = (b: Box3) => b.getSize(new Vector3()).y;

  it("really crouch, on the floor, and their paws never sink while they are down", () => {
    const stand = at({});
    for (const up of [true, false]) {
      expect(height(at({ leap: { k: 0.18, up } }))).toBeLessThan(height(stand) - 0.02);
      for (const k of [0.05, 0.1, 0.18, 0.24, 0.3, 0.7, 0.75, 0.8, 0.9, 1]) {
        expect(at({ leap: { k, up } }).min.y).toBeGreaterThan(stand.min.y - 0.012);
        expect(at({ leap: { k, up } }).min.y).toBeLessThan(stand.min.y + 0.03);
      }
    }
  });

  it("a leap that starts or ends is the standing pose; a step fades with `stride`; sitting comes gradually", () => {
    const same = (a: Box3, b: Box3) => expect(a.min.distanceTo(b.min) + a.max.distanceTo(b.max)).toBeLessThan(1e-6);
    same(at({ leap: { k: 0, up: true } }), at({}));
    same(at({ leap: { k: 1, up: false } }), at({}));
    same(at({ gait: 1.3, stride: 0 }), at({}));
    same(at({ sitting: 1 }), at({ state: "sit" }));
    same(at({ sitting: 0 }), at({}));
  });
});

describe("the residents' layer and the leap", () => {
  const residents = [{ id: "a", name: "A", model: "cat" as const }];
  const make = (spot: typeof FLOOR | typeof TOP) => {
    const l = new ResidentsLayer(ROOM);
    l.set(residents, [spot]);
    const rig = (l as unknown as { rigs: Map<string, { at: typeof FLOOR; hit: { position: Vector3 }; pet: { root: { position: Vector3 } } }> }).rigs.get("a")!;
    return { l, rig };
  };
  const total = (r: { segMs: number[] }) => r.segMs.reduce((a, b) => a + b, 0);

  it("a new order in the air never drops it through the sofa: it lands, then obeys", async () => {
    const { l, rig } = make(FLOOR);
    let done = 0;
    void l.command("a", { go: TOP }, true, 0).then(() => done++);
    const r = route(ROOM, FLOOR, TOP);
    const j = r.jumps![0];
    const mid = r.segMs.slice(0, j).reduce((a, b) => a + b, 0) + r.segMs[j] * 0.6;
    for (let t = 0; t <= mid; t += 40) l.update(t);
    const z0 = rig.hit.position.y;
    void l.command("a", { go: FLOOR }, true, mid).then(() => done++);
    let last = rig.hit.position.clone();
    let onSeat = false;
    for (let t = mid; t < mid + 12000; t += 40) {
      l.update(t);
      expect(rig.hit.position.distanceTo(last)).toBeLessThan(0.2);
      last = rig.hit.position.clone();
      if (Math.abs(last.z - (1.9 - ROOM.size.depth / 2)) < 0.01 && last.y > 0.5) onSeat = true;
    }
    expect(z0).toBeGreaterThan(0.4);
    expect(onSeat).toBe(true);
    expect(rig.at).toMatchObject({ x: 2, y: 1 });
    await Promise.resolve();
    expect(done).toBe(2);
  });

  it("told to spin in the air, it spins once it has landed", () => {
    const { l, rig } = make(FLOOR);
    void l.command("a", { go: TOP }, true, 0);
    const r = route(ROOM, FLOOR, TOP);
    const j = r.jumps![0];
    const mid = r.segMs.slice(0, j).reduce((a, b) => a + b, 0) + r.segMs[j] * 0.5;
    for (let t = 0; t <= mid; t += 40) l.update(t);
    void l.command("a", { spin: 1 }, true, mid);
    for (let t = mid; t < mid + 6000; t += 40) l.update(t);
    expect(rig.at).toMatchObject({ x: 1, y: 1.9, z: 0.52, climb: 0 });
  });

  it("video mode: going back in time shows the same place as the first time", () => {
    const { l, rig } = make(FLOOR);
    void l.command("a", { go: TOP }, true, 0);
    const ms = total(route(ROOM, FLOOR, TOP));
    const seen = new Map<number, Vector3>();
    for (let t = 0; t < ms; t += 100) {
      l.resetThrottle();
      l.update(t);
      seen.set(t, rig.pet.root.position.clone());
    }
    for (const t of [...seen.keys()].reverse()) {
      l.resetThrottle();
      l.update(t);
      expect(rig.pet.root.position.distanceTo(seen.get(t)!)).toBeLessThan(1e-9);
    }
  });

  it("reduced motion: it appears on the seat, and turning motion off in mid-air ends the leap there", () => {
    const a = make(FLOOR);
    void a.l.command("a", { go: TOP }, false, 0);
    expect(a.rig.at).toEqual(TOP);
    const b = make(FLOOR);
    void b.l.command("a", { go: TOP }, true, 0);
    const r = route(ROOM, FLOOR, TOP);
    const mid = r.segMs.slice(0, r.jumps![0]).reduce((x, y) => x + y, 0) + 200;
    for (let t = 0; t <= mid; t += 40) b.l.update(t);
    expect(walkAt(r, mid).air).toBe(true);
    b.l.setMotion(false);
    b.l.settle();
    expect(b.rig.at).toEqual(TOP);
    expect(b.rig.pet.root.position.y).toBeCloseTo(0.012 + 0.52);
  });

  it("lying down, it gets up before it goes or turns anywhere; a pet with no such clip starts at once", () => {
    for (const rise of [1400, undefined]) {
      for (const cmd of [{ go: { ...FLOOR, x: 3 } }, { go: { ...FLOOR, x: 1.2 } }, { go: TOP }, { spin: 1 }]) {
        const { l, rig } = make({ ...FLOOR, pose: "sleep" as "sit" });
        const pet = (rig as unknown as { pet: { riseMs?: number } }).pet;
        if (rise) pet.riseMs = rise;
        const root = rig.pet.root as unknown as { position: Vector3; rotation: { y: number } };
        const seen = () => [root.position.x, root.position.z, root.rotation.y];
        const before = seen();
        void l.command("a", cmd, true, 0);
        l.update(0);
        for (let t = 40; t <= (rise ? 1360 : 600); t += 40) l.update(t);
        if (rise) expect(seen()).toEqual(before);
        else expect(seen()).not.toEqual(before);
        if (rise) for (let t = 1400; t <= 2000; t += 40) l.update(t);
        expect(seen()).not.toEqual(before);
      }
    }
  });
});
