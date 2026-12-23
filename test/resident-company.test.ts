import { describe, expect, it } from "vitest";
import type { Box, RoomSpec } from "../src/room";
import { GENERIC_ROOM } from "../src/room-config";
import { bodyGap, plan, seatLanes, trackOf, type Body } from "../src/resident-company";
import { ResidentsLayer } from "../src/residents-scene";
import { route, type Resident, type Spot } from "../src/residents";

// a sofa of two cushions with its arms and its back, on the far side of a long room, and a high narrow perch
const SOFA: Box[] = [
  [1.6, 3.4, 2.3, 3.2, 0.05, 0.42],
  [1.6, 3.4, 2.95, 3.2, 0.05, 0.95],
  [1.6, 1.8, 2.3, 2.95, 0.05, 0.65],
  [3.2, 3.4, 2.3, 2.95, 0.05, 0.65],
  [1.83, 2.48, 2.35, 2.9, 0.42, 0.52],
  [2.51, 3.17, 2.35, 2.9, 0.42, 0.52],
];
const ROOM: RoomSpec = {
  ...GENERIC_ROOM,
  size: { length: 8, depth: 3.3, height: 2.4 },
  furniture: [
    { name: "sofa", finish: "sofa", boxes: SOFA },
    { name: "perch", finish: "wood", boxes: [[6, 6.5, 2.6, 3.1, 0, 0.5]] },
    { name: "cabinet", finish: "wood", boxes: [[2.7, 4.6, 0, 0.45, 0, 0.5]] },
  ] as RoomSpec["furniture"],
  climbs: [
    { name: "Sofa", jump: true, path: [[3, 1.85, 0], [3, 2.6, 0.52]], heading: -Math.PI / 2 },
    { name: "Perch", jump: true, path: [[6.25, 2.2, 0], [6.25, 2.85, 0.5]], heading: -Math.PI / 2 },
  ],
};
const BIG: Resident = { id: "big", model: "dog", size: 0.5 };
const CAT: Resident = { id: "cat", model: "cat" };
const SIZE: Record<string, number> = { big: 0.5, cat: 0.42, third: 0.42 };
const sofa = (pose: Spot["pose"] = "sit"): Spot => ({ x: 3, y: 2.6, z: 0.52, climb: 0, heading: -Math.PI / 2, pose });
const perch: Spot = { x: 6.25, y: 2.85, z: 0.5, climb: 1, heading: -Math.PI / 2, pose: "sit" };
const foot: Spot = { x: 3, y: 1.85, heading: -Math.PI / 2, pose: "sit" };
const floor = (x: number, y: number, pose: Spot["pose"] = "sit", heading = 0): Spot => ({ x, y, heading, pose });

type Rig = { at: Spot; walk?: unknown; pet: { place(p: unknown, t?: number): void } };
class World {
  t = 0;
  min = Infinity;
  l: ResidentsLayer;
  now = new Map<string, Body>();
  steps = 0;
  constructor(spots: Record<string, Spot>, room = ROOM, list = [BIG, CAT].filter((r) => spots[r.id])) {
    this.l = new ResidentsLayer(room);
    this.l.set(list, list.map((r) => spots[r.id]));
    for (const [id, rig] of this.rigs) {
      const see = (p: { x: number; y: number; z?: number; heading: number; state: string; leap?: { k: number } }) => {
        const before = this.now.get(id);
        if (before) this.jumpiest = Math.max(this.jumpiest, Math.hypot(p.x - before.x, p.y - before.y));
        this.now.set(id, { x: p.x, y: p.y, z: p.z ?? 0, heading: p.heading, lying: p.state === "sleep", size: SIZE[id], air: !!p.leap && p.leap.k > 0.3 && p.leap.k < 0.7 });
      };
      const place = rig.pet.place;
      rig.pet.place = (p, t) => (see(p as never), place(p, t));
      see({ ...rig.at, state: rig.at.pose });
    }
  }
  jumpiest = 0;
  get rigs() {
    return (this.l as unknown as { rigs: Map<string, Rig> }).rigs;
  }
  at = (id: string) => this.rigs.get(id)!.at;
  done: Record<string, number> = {};
  send(id: string, to: Spot, animate = true) {
    void this.l.command(id, { go: to }, animate, this.t).then(() => (this.done[id] = (this.done[id] ?? 0) + 1));
  }
  gap() {
    const b = [...this.now.values()];
    let m = Infinity;
    for (let i = 0; i < b.length; i++) for (let j = 0; j < i; j++) m = Math.min(m, bodyGap(b[i], b[j]));
    return m;
  }
  run(ms = 20000) {
    const end = this.t + ms;
    while (this.t < end) {
      this.t += 40;
      this.l.update(this.t);
      this.min = Math.min(this.min, this.gap());
    }
    return this;
  }
  still = () => [...this.rigs.values()].every((r) => !r.walk);
}

describe("bodyGap", () => {
  const b = (o: Partial<Body>): Body => ({ x: 0, y: 0, z: 0, heading: 0, lying: false, size: 0.5, ...o });
  it("knows the length, the width and the pose of each one", () => {
    const nose = bodyGap(b({}), b({ x: 1 }));
    const side = bodyGap(b({}), b({ y: 1 }));
    expect(nose).toBeCloseTo(1 - 0.58, 2);
    expect(side).toBeGreaterThan(nose + 0.25);
    expect(bodyGap(b({ lying: true }), b({ y: 1 }))).toBeLessThan(side);
    expect(bodyGap(b({}), b({ x: 0.1 }))).toBeLessThan(0);
  });
  it("one well above the other is not in its way, unless it is flying over it", () => {
    expect(bodyGap(b({}), b({ z: 0.8 }))).toBe(Infinity);
    expect(bodyGap(b({}), b({ z: 0.8, air: true }))).toBeLessThan(0);
  });
});

describe("seatLanes", () => {
  it("the whole seat, off its arms; a narrow perch has no room beside", () => {
    const xs = seatLanes(ROOM, 0, 0.5).map(([x]) => 3 + x);
    expect(xs[0]).toBeCloseTo(3);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(1.95);
    expect(Math.min(...xs)).toBeLessThan(2.15);
    expect(Math.max(...xs)).toBeLessThanOrEqual(3.05);
    for (const [x] of seatLanes(ROOM, 1, 0.5)) expect(Math.abs(x)).toBeLessThan(0.15);
  });
  it("never over thin air: without the furniture under it there is one lane; nor on a ladder", () => {
    expect(seatLanes({ ...ROOM, furniture: [] }, 0, 0.5)).toEqual([[0, 0]]);
    expect(seatLanes({ ...ROOM, climbs: [{ ...ROOM.climbs![0], jump: undefined }] }, 0, 0.5)).toEqual([[0, 0]]);
  });
});

describe("two residents and the sofa", () => {
  it("both sent up at once: side by side, never through each other", () => {
    const w = new World({ big: floor(2.4, 1.3), cat: floor(3.4, 1.3) });
    w.send("big", sofa());
    w.send("cat", sofa());
    w.run();
    expect([w.at("big").climb, w.at("cat").climb]).toEqual([0, 0]);
    expect(w.at("big").x).toBeCloseTo(3);
    expect(w.min).toBeGreaterThan(0.02);
  });

  it("one up there: the other one takes the free side; both lie down; both go down at once", async () => {
    const w = new World({ big: sofa(), cat: floor(3.4, 1.3) });
    w.send("cat", sofa());
    w.run();
    expect(w.at("cat")).toMatchObject({ climb: 0, z: 0.52 });
    for (const id of ["big", "cat"]) w.send(id, { ...w.at(id), pose: "sleep" });
    w.run(3000);
    expect(w.min).toBeGreaterThan(0.02);
    for (const id of ["big", "cat"]) w.send(id, foot);
    w.run();
    expect([w.at("big").climb, w.at("cat").climb]).toEqual([undefined, undefined]);
    expect(w.min).toBeGreaterThan(0.02);
    await Promise.resolve();
    expect(w.done).toEqual({ big: 2, cat: 3 });
  });

  it("one goes up while the other one comes down, whichever is told first and whenever", () => {
    for (const first of ["big", "cat"])
      for (const later of [0, 120, 400, 900, 1500, 2200]) {
        const up = first === "big" ? "cat" : "big";
        for (const order of [[first, up], [up, first]]) {
          const w = new World({ [first]: sofa(), [up]: floor(3, 1.4) } as Record<string, Spot>);
          w.send(order[0], order[0] === up ? sofa() : foot);
          w.run(later);
          w.send(order[1], order[1] === up ? sofa() : foot);
          w.run();
          expect(w.at(up).climb).toBe(0);
          expect(w.at(first).climb).toBeUndefined();
          expect(w.min, `${order} +${later}`).toBeGreaterThan(0);
        }
      }
  });

  it("somebody sitting at its foot: it comes down beside", () => {
    const w = new World({ big: sofa(), cat: foot });
    w.send("big", foot);
    w.run();
    expect(w.at("big").climb).toBeUndefined();
    expect(w.min).toBeGreaterThan(0.02);
  });

  it("told to go where it already is up there, it stays", () => {
    const w = new World({ big: sofa(), cat: floor(3.4, 1.3) });
    w.send("cat", sofa());
    w.run();
    const x = w.at("cat").x;
    w.send("cat", sofa());
    w.run();
    expect(w.at("cat").x).toBeCloseTo(x);
  });

  it("no free side (a narrow perch): the one up there steps aside, then the other one goes up", async () => {
    const w = new World({ big: perch, cat: floor(5.4, 1.4) });
    w.send("cat", perch);
    w.run();
    await Promise.resolve();
    expect(w.at("cat").climb).toBe(1);
    expect(w.at("big").climb).toBeUndefined();
    expect(w.min).toBeGreaterThan(0);
    expect(w.done.cat).toBe(1);
  });

  it("both turning round up there: one after the other when there is no room for both at once", async () => {
    for (const late of [120, 400, 700, 1100]) {
      const w = new World({ big: { ...sofa(), x: 2.5 }, cat: { ...sofa(), x: 3 } });
      const spun: string[] = [];
      void w.l.command("big", { spin: 2 }, true, w.t).then(() => spun.push("big"));
      w.run(late);
      void w.l.command("cat", { spin: 2 }, true, w.t).then(() => spun.push("cat"));
      w.run(12000);
      await Promise.resolve();
      expect(w.min, `${late} ms later`).toBeGreaterThan(0);
      expect(spun.sort()).toEqual(["big", "cat"]);
    }
  });

  it("without motion they still appear side by side", () => {
    const w = new World({ big: floor(2, 1.3), cat: floor(4, 1.3) });
    w.send("big", sofa(), false);
    w.send("cat", sofa(), false);
    expect(w.gap()).toBeGreaterThan(0.02);
    expect(w.at("cat").climb).toBe(0);
  });
});

describe("two residents on the floor", () => {
  it("round the one in the way, whatever its pose, and to its place all the same", () => {
    for (const pose of ["sit", "sleep"] as const)
      for (const heading of [0, 0.8, Math.PI / 2, 2.4]) {
        const w = new World({ big: floor(1.2, 1.3), cat: floor(2.5, 1.32, pose, heading) });
        w.send("big", floor(4, 1.3));
        w.run();
        expect(w.at("big")).toMatchObject({ x: 4, y: 1.3 });
        expect(w.min).toBeGreaterThan(0.02);
      }
  });

  it("never stops on top of her: right beside", () => {
    const w = new World({ big: floor(1.2, 1.3), cat: floor(4, 1.3) });
    w.send("big", floor(4, 1.3));
    w.run();
    expect(w.min).toBeGreaterThan(0.02);
    expect(Math.hypot(w.at("big").x - 4, w.at("big").y - 1.3)).toBeLessThan(0.8);
  });

  it("both walking and crossing: they pass at a distance or one waits", () => {
    for (const later of [0, 300, 800, 1400]) {
      const w = new World({ big: floor(1, 1.3), cat: floor(5.4, 1.3) });
      w.send("big", floor(4.4, 1.35));
      w.run(later);
      w.send("cat", floor(1.8, 1.35));
      w.run();
      expect(w.at("big").x).toBeCloseTo(4.4);
      expect(w.at("cat").x).toBeCloseTo(1.8);
      expect(w.min, `+${later}`).toBeGreaterThan(0);
    }
  });

  it("a passage with no way round: the order is finished anyway", () => {
    const narrow = { ...ROOM, furniture: [...ROOM.furniture, { name: "wall", finish: "wood", boxes: [[4.6, 5.2, 0, 1.1, 0, 1], [4.6, 5.2, 1.75, 3.3, 0, 1]] }] as RoomSpec["furniture"] };
    const w = new World({ big: floor(4, 1.4), cat: floor(4.9, 1.42) }, narrow);
    w.send("big", floor(6, 1.4));
    w.run();
    expect(w.at("big")).toMatchObject({ x: 6, y: 1.4 });
  });

  it("its place is behind her in a corner: it stops this side of her", () => {
    const nook = { ...ROOM, furniture: [...ROOM.furniture, { name: "table", finish: "wood", boxes: [[6.6, 8, 0, 2.4, 0, 1]] }] as RoomSpec["furniture"] };
    const w = new World({ big: floor(5, 1.4), cat: floor(7, 2.75) }, { ...nook, furniture: nook.furniture.filter((f) => f.name !== "perch") });
    w.send("big", floor(7.3, 2.75));
    w.run();
    expect(w.min).toBeGreaterThan(0);
    expect(w.at("big").x).toBeLessThan(7);
    expect(w.at("big").x).toBeGreaterThan(6);
  });

  it("round somebody at rest, from anywhere to anywhere: not even with its tail or its nose where it turns", () => {
    const at = [floor(0.7, 2.6), floor(0.7, 0.7), floor(2.2, 1.5), floor(4, 1.5), floor(5.2, 0.8), floor(5.2, 2.8), floor(7.4, 0.6), floor(7.4, 2.7)];
    const bad: string[] = [];
    for (const lying of ["sit", "sleep"] as const)
      for (const who of at)
        for (const from of at)
          for (const to of at) {
            if (new Set([who, from, to]).size < 3) continue;
            const p = plan({ room: ROOM, size: SIZE.big, from, to, now: 0, rise: 0, others: [trackOf(SIZE.cat, { ...who, pose: lying, heading: 0.4 })] });
            if (p.meets) bad.push(`${from.x},${from.y} > ${to.x},${to.y} by ${who.x},${who.y} ${lying}`);
          }
    expect(bad).toEqual([]);
  });

  it("does not get to a corner first when somebody will then shut it in", () => {
    // a dead end, only as wide as one of them; the other one is on its way to its mouth
    const room: RoomSpec = { ...ROOM, climbs: [], furniture: [{ name: "wall", finish: "wood", boxes: [[5.6, 8, 0, 2.55, 0, 1]] }] as RoomSpec["furniture"] };
    const [cat, far] = [floor(1, 2.87), floor(3, 1)];
    const way = route(room, cat, floor(6.6, 2.87));
    const p = plan({ room, size: SIZE.big, from: far, to: floor(7.5, 2.87), now: 0, rise: 0, others: [trackOf(SIZE.cat, cat, { way, start: 0, to: floor(6.6, 2.87) })] });
    expect(p.meets).toBe(0);
    expect(p.to.x).toBeLessThan(6.6);
  });

  it("a new list starts apart too", () => {
    expect(new World({ big: floor(3, 1.4), cat: floor(3.1, 1.4) }).gap()).toBeGreaterThan(0.02);
  });
});

describe("any orders at any time", () => {
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = <V,>(v: V[]) => v[Math.floor(rand() * v.length)];

  it("nobody gets stuck, nobody jumps from place to place, and they stay apart", async () => {
    let sent = 0;
    const w = new World({ big: floor(2.2, 1.4), cat: floor(4, 1.4) });
    let touching = 0;
    for (let k = 0; k < 250; k++) {
      const id = pick(["big", "cat"]);
      const at = w.l.info(id)!.at;
      const to = pick<Spot>([sofa(), sofa(), at.climb === 0 ? foot : sofa(), { ...at, pose: "sleep" }, { ...at, pose: "sit" }, floor(1, 1.2), floor(2.7, 1.5), floor(4.5, 1.5), floor(5, 0.8), floor(7, 2.5)]);
      w.send(id, to);
      sent++;
      w.min = Infinity;
      w.run(pick([80, 400, 1200, 3000, 9000]));
      if (w.min < 0) touching++;
    }
    w.run(30000);
    await Promise.resolve();
    expect(w.still()).toBe(true);
    expect(w.done.big + w.done.cat).toBe(sent);
    expect(w.jumpiest).toBeLessThan(0.2);
    expect(touching).toBeLessThanOrEqual(2); // re-ordered while already face to face
  }, 60000);
});

describe("a resident on its own", () => {
  it("walks straight there from the moment it is told, whatever company would do", () => {
    const spots = [floor(1, 1.2), sofa(), floor(4.5, 1.5), perch, foot, floor(7, 2.5), sofa("sleep"), floor(2.2, 0.8)];
    for (const from of spots)
      for (const to of spots) {
        if (from === to) continue;
        const l = new ResidentsLayer(ROOM);
        l.set([BIG], [from]);
        l.go("big", to, true, 1000);
        const walk = (l as unknown as { rigs: Map<string, { walk?: Record<string, unknown> }> }).rigs.get("big")!.walk;
        if (!walk) continue;
        const { start, ms, to: end, rested, gait0, ...way } = walk;
        expect(way).toEqual(route(ROOM, from, to));
        expect({ start, end, rested, gait0 }).toEqual({ start: 1000, end: to, rested: true, gait0: 0 });
        expect(ms).toBeCloseTo((way as { segMs: number[] }).segMs.reduce((a, b) => a + b, 0));
      }
  });
});
