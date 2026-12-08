import { describe, expect, it } from "vitest";
import { giftAt, openSides, planThrow, RELEASE_K, THROW_K, throwArmTime, THROWN_GIFT, THROW_SPOT } from "../src/gift-throw";
import { FINALE_K, giftLayout, SLEIGH_MS } from "../src/xmas";
import { WAVE_K } from "../src/sleigh-fx";

const ROOM = { length: 7.8, depth: 3.3, height: 2.6 };
const inside = (p: number[]) => Math.abs(p[0]!) <= ROOM.length / 2 && Math.abs(p[2]!) <= ROOM.depth / 2;
const LAND: [number, number, number] = [1.2, 0, -0.9];
const REST = 0.06;

describe("the gift-bringer's throw", () => {
  it("comes after the wave and the star's flash, while the sleigh is still near", () => {
    expect(THROW_K).toBeGreaterThan(WAVE_K + 2000 / SLEIGH_MS);
    expect(THROW_K).toBeGreaterThan(FINALE_K);
    expect(RELEASE_K).toBeGreaterThan(THROW_K);
    expect(RELEASE_K).toBeLessThan(0.55);
  });
  it("swings the arm with the wave clip: up before the release, down after it, untouched otherwise", () => {
    expect(throwArmTime(THROW_K - 0.01)).toBeUndefined();
    expect(throwArmTime(THROW_K)).toBeCloseTo(0, 5);
    expect(throwArmTime(RELEASE_K - 1e-6)).toBeCloseTo(0.4, 3); // arm fully up, no side wave
    expect(throwArmTime(RELEASE_K)).toBeCloseTo(1.7, 5); // same pose: the clip's lowering
    expect(throwArmTime(RELEASE_K + 0.01)!).toBeGreaterThan(1.7);
    expect(throwArmTime(RELEASE_K + 0.05)).toBeUndefined();
  });
});

describe("where the thrown gift lands", () => {
  const box = THROWN_GIFT;
  const half = Math.hypot(box.w, box.d) / 2;
  it("lands beside the tree, clear of the lowest branches and within the presents' reach", () => {
    const r = Math.hypot(THROW_SPOT.x, THROW_SPOT.z);
    expect(r - half).toBeGreaterThan(0.56); // lowest tier's radius
    expect(r + half).toBeLessThanOrEqual(0.817); // the closed pile's reach, checked against walls and furniture
  });
  it("faces the room's camera (tree-local +z) and does not land on a present already there", () => {
    expect(THROW_SPOT.z).toBeGreaterThan(0.6);
    for (const g of giftLayout(24)) {
      const gap = Math.hypot(g.x - THROW_SPOT.x, g.z - THROW_SPOT.z) - half - Math.hypot(g.w, g.d) / 2;
      expect(gap).toBeGreaterThan(-0.02);
    }
  });
  it("is a present like the others (palette colours, a closed box)", () => {
    expect(box.y).toBe(0);
    expect(box.h).toBeGreaterThan(0.05);
    expect(box.w).toBeLessThan(0.2);
  });
});

describe("the gift's flight", () => {
  const cases: [string, [number, number, number]][] = [
    ["over the roof", [0.5, 3.0, 0.2]],
    ["outside the house, low", [-5.2, 1.4, 2.6]],
    ["outside, high and far", [6, 4.5, -3]],
  ];
  for (const [name, from] of cases) {
    const plan = planThrow(from, LAND, ROOM, REST);
    it(`${name}: starts at the sack and ends resting on the spot`, () => {
      expect(plan.at(0).pos).toEqual(from);
      const end = plan.at(plan.duration + 2);
      expect(end.pos[0]).toBeCloseTo(LAND[0], 5);
      expect(end.pos[1]).toBeCloseTo(REST, 5);
      expect(end.pos[2]).toBeCloseTo(LAND[2], 5);
      expect(end.landed).toBe(true);
      expect(end.rot[0]).toBeCloseTo(0, 5);
      expect(end.rot[2]).toBeCloseTo(0, 5);
    });
    it(`${name}: never crosses a wall (enters the room above it)`, () => {
      let prev = plan.at(0).pos;
      for (let i = 1; i <= 400; i++) {
        const p = plan.at((i / 400) * plan.duration).pos;
        if (!inside(prev) && inside(p)) expect(p[1]).toBeGreaterThan(ROOM.height);
        prev = p;
      }
    });
    it(`${name}: a believable toss (0.6 to 3 s, spinning while it falls)`, () => {
      expect(plan.duration).toBeGreaterThanOrEqual(0.6);
      expect(plan.duration).toBeLessThanOrEqual(3);
      const mid = plan.at(plan.duration / 2).rot;
      expect(Math.abs(mid[0]) + Math.abs(mid[2])).toBeGreaterThan(0.5);
    });
  }
  describe("from the hand over the tree, inside the room", () => {
    const from: [number, number, number] = [0.9, 1.9, -0.6];
    const plan = planThrow(from, LAND, ROOM, REST);
    const pts = Array.from({ length: 401 }, (_, i) => plan.at((i / 400) * plan.duration).pos);
    it("leaves the hand exactly and lands on the spot", () => {
      expect(plan.at(0).pos).toEqual(from);
      expect(pts[400]![0]).toBeCloseTo(LAND[0], 5);
      expect(pts[400]![1]).toBeCloseTo(REST, 5);
    });
    it("is a short visible toss, never up to the ceiling: lifts a little over the hand, then falls", () => {
      const peak = Math.max(...pts.map((p) => p[1]));
      expect(peak).toBeGreaterThan(from[1] + 0.1);
      expect(peak).toBeLessThan(from[1] + 0.5);
      expect(plan.duration).toBeGreaterThan(0.8);
      expect(plan.duration).toBeLessThan(2);
    });
    it("is one ballistic arc: even over the floor, constant downward curvature, no jumps", () => {
      const dt = plan.duration / 400;
      for (let i = 1; i < 400; i++) {
        const [a, b, c] = [pts[i - 1]!, pts[i]!, pts[i + 1]!];
        expect(b[0] - a[0]).toBeCloseTo(c[0] - b[0], 9);
        expect(b[2] - a[2]).toBeCloseTo(c[2] - b[2], 9);
        expect((c[1] - 2 * b[1] + a[1]) / dt ** 2).toBeCloseTo(-4.9, 3);
        expect(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])).toBeLessThan(0.05);
      }
    });
  });
  describe("from the camera's side, through the cut-away wall (real HA, 0.9.2's throw)", () => {
    // measured in HA: the mitten at the release, in front of the near wall (z > depth/2) and over its top
    const from: [number, number, number] = [1.349, 3.027, 3.319];
    const land: [number, number, number] = [0.817, 0, 1.372];
    const plan = planThrow(from, land, { ...ROOM, open: ["z+"] }, REST);
    const pts = Array.from({ length: 401 }, (_, i) => plan.at((i / 400) * plan.duration).pos);
    it("does not hop the near wall (it is faded out): a short toss straight down to the spot", () => {
      expect(Math.max(...pts.map((p) => p[1]))).toBeLessThan(from[1] + 0.5);
      expect(plan.duration).toBeLessThan(2);
      expect(pts[400]![2]).toBeCloseTo(land[2], 5);
    });
    it("still hops a standing wall", () => {
      const closed = planThrow(from, land, ROOM, REST);
      let prev = closed.at(0).pos;
      for (let i = 1; i <= 400; i++) {
        const p = closed.at((i / 400) * closed.duration).pos;
        if (!inside(prev) && inside(p)) expect(p[1]).toBeGreaterThan(ROOM.height);
        prev = p;
      }
    });
  });
  it("bounces softly once on the floor, then stays", () => {
    const plan = planThrow([0.5, 3, 0.2], LAND, ROOM, REST);
    const hit = plan.at(plan.duration);
    expect(hit.pos[1]).toBeCloseTo(REST, 5);
    const ys = Array.from({ length: 50 }, (_, i) => plan.at(plan.duration + (i / 50) * 0.6).pos[1]);
    const peak = Math.max(...ys) - REST;
    expect(peak).toBeGreaterThan(0.02);
    expect(peak).toBeLessThan(0.12);
    expect(plan.at(plan.duration + 1).pos[1]).toBeCloseTo(REST, 5);
    expect(plan.at(plan.duration - 0.01).landed).toBe(false);
  });
});

describe("openSides", () => {
  it("are the walls the camera is beyond (the cutaway fades them)", () => {
    expect(openSides([0, 7, 9], ROOM)).toEqual(["z+"]);
    expect(openSides([-6, 7, -3], ROOM)).toEqual(["x-", "z-"]);
    expect(openSides([0, 7, 0], ROOM)).toEqual([]);
  });
});

describe("the gift over the flight", () => {
  const plan = planThrow([0.5, 3, 0.2], LAND, ROOM, REST);
  it("is hidden until the release and fades out before the flight ends (the day's count is untouched)", () => {
    expect(giftAt(RELEASE_K - 0.001, plan).visible).toBe(false);
    expect(giftAt(RELEASE_K, plan).visible).toBe(true);
    expect(giftAt(RELEASE_K, plan).opacity).toBe(1);
    expect(giftAt(0.85, plan).opacity).toBe(1);
    expect(giftAt(0.94, plan).opacity).toBeGreaterThan(0);
    expect(giftAt(0.94, plan).opacity).toBeLessThan(1);
    expect(giftAt(0.99, plan).visible).toBe(false);
  });
  it("starts at the hand of the frame that launched it, however late that frame came", () => {
    const late = RELEASE_K + 0.02;
    expect(giftAt(late, plan, late).pos).toEqual(plan.at(0).pos);
    expect(giftAt(late - 0.001, plan, late).visible).toBe(false);
  });
  it("sparkles a moment when it lands", () => {
    const land = RELEASE_K + (plan.duration * 1000) / SLEIGH_MS;
    expect(giftAt(land - 0.005, plan).sparkle).toBe(0);
    expect(giftAt(land + 0.005, plan).sparkle).toBeGreaterThan(0.5);
    expect(giftAt(land + 2000 / SLEIGH_MS, plan).sparkle).toBe(0);
  });
});
