import { AnimationClip, Box3, Group, Object3D, Vector3, VectorKeyframeTrack } from "three";
import { describe, expect, it } from "vitest";
import { buildPet, type PetPoseIn } from "../src/live-events";
import { ClipPlayer } from "../src/resident-clips";
import { WayBuilder } from "../src/resident-motion";
import { ResidentsLayer } from "../src/residents-scene";
import { isFree, route, walkAt, type Route, type Spot } from "../src/residents";
import { GENERIC_ROOM } from "../src/room-config";

const LEAP = { ...GENERIC_ROOM, climbs: [{ name: "Sofa", jump: true as const, path: [[1, 1, 0], [1, 1.9, 0.52]] as [number, number, number][], heading: -Math.PI / 2 }] };
const LADDER = { ...GENERIC_ROOM, climbs: [{ name: "Sofa", path: [[1.6, 1, 0], [1.3, 1, 0.2], [1, 1, 0.4], [1.05, 1.4, 0.5]] as [number, number, number][] }] };
const spot = (x: number, y: number, heading = 0, pose: Spot["pose"] = "sit"): Spot => ({ x, y, heading, pose });
const top = (z: number, x: number, y: number, heading = 0): Spot => ({ x, y, z, climb: 0, heading, pose: "sit" });
const total = (r: Route) => r.segMs.reduce((a, b) => a + b, 0);
const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
const FRAME = 1000 / 60;

const FLOOR = [spot(1.2, 1.2), spot(3.8, 1.3, 2.5), spot(2.5, 2.6, -1.2), spot(1.2, 0.3, 3), spot(3.8, 0.3, 0.4), spot(1.3, 1.25, 1.5)];
const WAYS: [string, typeof GENERIC_ROOM, Spot, Spot][] = [
  ...FLOOR.flatMap((a, i) => FLOOR.filter((_, k) => k !== i).map((b, k): [string, typeof GENERIC_ROOM, Spot, Spot] => [`floor ${i}-${k}`, GENERIC_ROOM, a, b])),
  ["leap up", LEAP, spot(3, 1), top(0.52, 1, 1.9, -Math.PI / 2)],
  ["leap down", LEAP, top(0.52, 1, 1.9, 1), spot(3, 1, 2)],
  ["ladder up", LADDER, spot(3, 1.2), top(0.5, 1.05, 1.4, -1.5)],
  ["ladder down", LADDER, top(0.5, 1.05, 1.4, -1.5), spot(3, 1.2)],
];

describe("turning", () => {
  it("never snaps, on any way: from the way it rested to the way it will rest", () => {
    for (const [name, room, from, to] of WAYS) {
      const r = route(room, from, to);
      let h = from.heading;
      for (let t = 0; t <= total(r) + FRAME; t += FRAME) {
        const p = walkAt(r, t);
        expect(apart(h, p.heading), `${name} at ${t}`).toBeLessThan(0.1);
        h = p.heading;
      }
      expect(apart(h, to.heading), name).toBeLessThan(0.01);
    }
  });

  it("goes where it faces: never sideways nor backwards", () => {
    for (const [name, room, from, to] of WAYS) {
      const r = route(room, from, to);
      let a = walkAt(r, 0);
      for (let t = 20; t <= total(r); t += 20) {
        const b = walkAt(r, t);
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d > 0.002 && !a.leap && !b.leap) expect(apart(Math.atan2(b.y - a.y, b.x - a.x), (a.heading + b.heading) / 2 + (Math.abs(a.heading - b.heading) > 3 ? Math.PI : 0)), `${name} at ${t}`).toBeLessThan(0.12);
        a = b;
      }
    }
  });

  it("turns the short way round, about in place when it is a big one, in well under a second", () => {
    const r = route(GENERIC_ROOM, spot(1.2, 1.3, Math.PI - 0.1), spot(3.6, 1.3, 0));
    let t = 0;
    while (apart(walkAt(r, t).heading, 0) > 0.6) t += 10;
    expect(t).toBeLessThan(900);
    expect(walkAt(r, t).x).toBeLessThan(1.25);
    const seen = walkAt(r, 300).heading;
    expect(seen).toBeLessThan(Math.PI - 0.1); // down through pi/2, not up through pi
    expect(seen).toBeGreaterThan(0);
  });

  it("a small one is made while it is already walking", () => {
    const r = route(GENERIC_ROOM, spot(1.2, 1.3, 0.4), spot(3.6, 1.3, 0.2));
    expect(walkAt(r, 300).x).toBeGreaterThan(1.23);
  });

  it("rounds its corners off, off the furniture", () => {
    const from = spot(1.2, 0.3);
    const to = spot(3.8, 0.3);
    const r = route(GENERIC_ROOM, from, to);
    let slowest = 9;
    for (let t = 1500; t < total(r) - 1500; t += FRAME) {
      const p = walkAt(r, t);
      slowest = Math.min(slowest, p.speed);
      expect(isFree(GENERIC_ROOM, [p.x, p.y], undefined, 0.09)).toBe(true);
    }
    expect(slowest).toBeGreaterThan(0.1);
  });

  it("keeps its pace after a bend, whichever way it faces", () => {
    for (let a = -3; a < 3.2; a += 0.4) {
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const way = new WayBuilder([0, 0, 0], a, 0, () => true);
      way.walk([{ to: [c, s, 0], max: 0.6 }, { to: [c - s, s + c, 0], max: 0.6 }], a + Math.PI / 2);
      const r = way.build(0);
      expect(r.at.at(-1)! / 1000).toBeLessThan(2 / 0.6 + 0.6);
    }
  });

  it("does not make an order feel slow", () => {
    // bends and corners included: about two turns' time more than its length asks for
    for (const [name, room, from, to] of WAYS.slice(0, 30)) {
      const r = route(room, from, to);
      const long = r.pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - r.pts[i][0], q[1] - r.pts[i][1]), 0);
      expect(total(r), name).toBeLessThan((long / 0.55) * 1000 + 2200);
    }
    // straight behind it: a turn round and the walk
    expect(total(route(GENERIC_ROOM, spot(1.2, 1.3, Math.PI), spot(3.2, 1.3, 0)))).toBeLessThan((2 / 0.55) * 1000 + 1000);
    expect(total(route(GENERIC_ROOM, spot(1.2, 1.3, 0), spot(3.2, 1.3, 0)))).toBeLessThan((2 / 0.55) * 1000 + 150);
  });
});

describe("speeding up and braking", () => {
  it("starts and stops at rest, with no jolt on the way", () => {
    for (const [name, room, from, to] of WAYS) {
      const r = route(room, from, to);
      let v = 0;
      let a = walkAt(r, 0);
      for (let t = 20; t <= total(r); t += 20) {
        const b = walkAt(r, t);
        if (a.leap || b.leap) {
          a = b;
          v = 0;
          continue;
        }
        const w = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.02;
        expect(Math.abs(w - v), `${name} at ${t}`).toBeLessThan(0.13);
        expect(w).toBeLessThan(0.95);
        v = w;
        a = b;
      }
      expect(v, name).toBeLessThan(0.1);
    }
  });

  it("told to go elsewhere while it walks, it does not stop dead: it goes on, or brakes first", () => {
    for (const heading of [0, 0.5, 1.5, 3]) {
      const from = { ...spot(2, 1.3, heading), speed: 0.55 };
      const r = route(GENERIC_ROOM, from, spot(3.8, 1.3, 0));
      expect(walkAt(r, 0).speed).toBeCloseTo(0.55);
      let v = 0.55;
      for (let t = 10; t < 1000; t += 10) {
        const w = walkAt(r, t).speed;
        expect(Math.abs(w - v)).toBeLessThan(0.05);
        v = w;
      }
    }
  });
});

describe("the gait", () => {
  it("goes with the ground it covers: shorter steps, just as many more, while it starts and stops", () => {
    for (const [name, room, from, to] of WAYS) {
      const r = route(room, from, to);
      let a = walkAt(r, 0);
      expect(a.stride).toBe(0);
      for (let t = 20; t <= total(r); t += 20) {
        const b = walkAt(r, t);
        const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        const g = b.gait - a.gait;
        expect(g).toBeGreaterThanOrEqual(-1e-9);
        if (a.leap && b.leap) expect(g).toBeLessThan(1e-6);
        // planted: each step as long as the ground covered in it
        else if (!a.leap && !b.leap && Math.min(a.stride, b.stride) > 0.4 && d > 0.004 && Math.abs(a.twist) + Math.abs(b.twist) < 0.01) expect((g * (a.stride + b.stride)) / 2 / d, `${name} at ${t} ${JSON.stringify([a, b])}`).toBeCloseTo(1, 0);
        a = b;
      }
      expect(a.stride, name).toBeLessThan(0.1);
    }
  });

  it("the clip shows the frame of the ground covered, 0.55 m/s at 2.2x, and stands still when it does", () => {
    const root = new Group();
    const b = new Object3D();
    b.name = "b";
    root.add(b);
    const track = (name: string, y: number, k: number) => new AnimationClip(name, 1, [new VectorKeyframeTrack("b.position", [0, 1], [0, y, 0, k, y, 0])]);
    const p = new ClipPlayer(root, [track("walk", 1, 1), track("idle", 0, 0)], () => 0.5);
    p.setState("rest");
    for (let t = 0; t < 500; t += 33) p.tick(t, true);
    p.setState("walk");
    const at = (walked: number, stride: number, t: number) => {
      p.setGait(walked, stride);
      p.tick(t, true);
    };
    for (let t = 500; t < 1000; t += 33) at(0, 0, t);
    expect(b.position.y).toBeCloseTo(0); // standing: the still pose
    at(0.1, 1, 1033);
    expect(b.position.x).toBeCloseTo(0.4);
    expect(b.position.y).toBeCloseTo(1);
    at(0.1, 1, 2000); // time alone moves nothing
    expect(b.position.x).toBeCloseTo(0.4);
    at(0.15, 0.5, 2033); // half a step: halfway to standing
    expect(b.position.x).toBeCloseTo(0.3);
    expect(b.position.y).toBeCloseTo(0.5);
    at(0.05, 1, 1500); // and back (video mode)
    expect(b.position.x).toBeCloseTo(0.2);
  });

  it("no pop into the walk nor out of it, whatever it was doing", () => {
    for (const before of ["idle", "sit"]) {
      const root = new Group();
      const b = new Object3D();
      b.name = "b";
      root.add(b);
      const track = (name: string, x: number) => new AnimationClip(name, 1, [new VectorKeyframeTrack("b.position", [0, 1], [x, 0, 0, x, 0, 0])]);
      const p = new ClipPlayer(root, [track("walk", 1), track("idle", 0), track("sit", -1)], () => 0.5);
      p.setState("rest");
      p.setSitting(before === "sit");
      let t = 0;
      for (; t < 700; t += 16) p.tick(t, true);
      let x = b.position.x;
      const step = () => {
        p.tick((t += 16), true);
        expect(Math.abs(b.position.x - x), `${before} ${t}`).toBeLessThan(0.2);
        x = b.position.x;
      };
      p.setState("walk");
      for (let i = 0; i < 40; i++) {
        p.setGait(i * 0.01, Math.min(1, i / 12));
        step();
      }
      expect(x).toBeCloseTo(1);
      p.setState("rest"); // stopped at once, in the middle of a step
      for (let i = 0; i < 40; i++) step();
      expect(x).toBeCloseTo(before === "sit" ? -1 : 0);
    }
  });

  it("the built-in pets keep their planted paws where they put them, straight on, on a bend and turning in place", () => {
    const pet = buildPet("cat", (x, y, z) => [x, z, y]);
    // the four legs are the root's children with a paw: groups of two meshes whose lowest point is the floor's
    const paws = (p: PetPoseIn) => {
      pet.place(p);
      pet.root.updateMatrixWorld(true);
      return pet.root.children.slice(1, 5).map((leg) => new Vector3(0, -0.09, 0).applyMatrix4(leg.matrixWorld));
    };
    for (const [ahead, twist] of [[1, 0], [0.6, 0], [1, 1.5], [0, 5]]) {
      const at = (g: number): PetPoseIn => {
        const heading = 0.3 + twist * g;
        const [x, y] = twist ? [(ahead / twist) * (Math.sin(heading) - Math.sin(0.3)), -(ahead / twist) * (Math.cos(heading) - Math.cos(0.3))] : [ahead * g * Math.cos(0.3), ahead * g * Math.sin(0.3)];
        return { x, y, heading, state: "walk", gait: 0, walked: g, ahead, twist };
      };
      let planted = 0;
      for (let g = 0; g < 0.4; g += 0.004) {
        const [a, b] = [paws(at(g)), paws(at(g + 0.004))];
        const floor = Math.min(...a.map((v) => v.y));
        a.forEach((v, i) => {
          if (v.y > floor + 0.0002 || b[i].y > floor + 0.0002) return;
          planted++;
          expect(Math.hypot(b[i].x - v.x, b[i].z - v.z), `ahead ${ahead} twist ${twist} at ${g}`).toBeLessThan(0.0009);
        });
      }
      expect(planted).toBeGreaterThan(150); // two paws of four, at least, nearly always
    }
  });
});

describe("the paws of the built-in pets", () => {
  it("lie flat on the floor all along a step, and do not roll", () => {
    const pet = buildPet("cat", (x, y, z) => [x, z, y]);
    const low = (g: number) => {
      pet.place({ x: g, y: 0, heading: 0, state: "walk", gait: 0, walked: g, ahead: 1, twist: 0 });
      pet.root.updateMatrixWorld(true);
      return pet.root.children.slice(1, 5).map((leg) => new Box3().setFromObject(leg.children[1], true).min.y);
    };
    let [min, max] = [9, 0];
    for (let g = 0; g < 0.4; g += 0.01) {
      const down = low(g).sort((a, b) => a - b).slice(0, 2); // half of them are always down
      min = Math.min(min, ...down);
      max = Math.max(max, ...down);
    }
    expect(max - min).toBeLessThan(0.003);
  });
});

describe("the layer", () => {
  const make = (at: Spot) => {
    const l = new ResidentsLayer(LEAP);
    l.set([{ id: "a", model: "cat" }], [at]);
    const rig = (l as unknown as { rigs: Map<string, { at: Spot; walk?: unknown; pet: { place(p: PetPoseIn, t?: number): void } }> }).rigs.get("a")!;
    const seen: PetPoseIn[] = [{ ...at, state: at.pose, gait: 0 } as PetPoseIn];
    const place = rig.pet.place;
    rig.pet.place = (p, t) => (seen.push(p), place(p, t));
    return { l, rig, seen };
  };

  it("a new order at any time, in the middle of a turn too: no snap, no jump, the steps go on", async () => {
    for (let later = 0; later < 4000; later += 170) {
      const { l, rig, seen } = make(spot(1.4, 1.2, 0));
      let done = 0;
      void l.command("a", { go: spot(3.8, 1.3, 1) }, true, 0).then(() => done++);
      let t = 0;
      for (; t <= later; t += 33) l.update(t);
      void l.command("a", { go: spot(1.3, 1.4, -2) }, true, t).then(() => done++);
      for (; t <= later + 12000; t += 33) l.update(t);
      for (let i = 1; i < seen.length; i++) {
        const [p, q] = [seen[i - 1], seen[i]];
        expect(apart(p.heading, q.heading), `+${later}`).toBeLessThan(0.2);
        expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeLessThan(0.05);
        if (p.walked !== undefined && q.walked !== undefined) expect(q.walked - p.walked).toBeLessThan(0.06);
      }
      expect(rig.walk).toBeUndefined();
      expect(rig.at).toMatchObject({ x: 1.3, y: 1.4 });
      await Promise.resolve();
      expect(done).toBe(2);
    }
  });

  it("gets up from sitting and sits down again little by little", () => {
    const { l, seen } = make(spot(1.4, 1.2, 0));
    l.go("a", spot(3, 1.2, 0), true, 0);
    for (let t = 0; t <= 6000; t += 33) l.update(t);
    const sit = seen.map((p) => p.sitting ?? (p.state === "sit" ? 1 : 0));
    expect(sit[0]).toBeGreaterThan(0.8);
    expect(sit.at(-1)).toBe(1);
    for (let i = 1; i < sit.length; i++) expect(Math.abs(sit[i] - sit[i - 1])).toBeLessThan(0.35);
  });

  it("already there, told to face elsewhere: it turns, it does not snap", () => {
    const { l, rig, seen } = make(spot(1.4, 1.2, 0));
    l.go("a", spot(1.4, 1.2, 2.5), true, 0);
    for (let t = 0; t <= 2000; t += 16) {
      l.resetThrottle();
      l.update(t);
    }
    for (let i = 1; i < seen.length; i++) expect(apart(seen[i - 1].heading, seen[i].heading)).toBeLessThan(0.12);
    expect(rig.at.heading).toBe(2.5);
  });
});
