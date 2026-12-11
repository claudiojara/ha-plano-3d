import { AnimationClip, Group, Object3D, VectorKeyframeTrack } from "three";
import { describe, expect, it } from "vitest";
import { ClipPlayer, hasResidentClips, pickFidget, restGapMs } from "../src/resident-clips";

// each clip moves bone "b" to its own x, so the pose shows which clip is on
const X: Record<string, number> = { walk: 1, idle: 2, wag: 3, laugh: 4, yawn: 5, sit: 6, lie_down: 7, sleep: 8 };
const clip = (name: string, secs = 1) => new AnimationClip(name, secs, [new VectorKeyframeTrack("b.position", [0, secs], [X[name], 0, 0, X[name], 0, 0])]);

function model(names = Object.keys(X)) {
  const root = new Group();
  const b = new Object3D();
  b.name = "b";
  root.add(b);
  return { root, b, clips: names.map((n) => clip(n, n === "lie_down" ? 1.4 : n === "sleep" ? 4 : 1)) };
}

/** runs the player from `t0` to `t1` (ms) at ~30 fps; returns the last time */
function run(p: ClipPlayer, t0: number, t1: number, motion = true) {
  for (let t = t0; t <= t1; t += 33) p.tick(t, motion);
  return t1;
}

describe("resident clips", () => {
  it("knows which models bring animations", () => {
    expect(hasResidentClips([clip("walk")])).toBe(true);
    expect(hasResidentClips([new AnimationClip("Take 001", 1, [])])).toBe(false);
  });

  it("picks fidgets among the clips the model has, by weight", () => {
    expect(pickFidget(() => true, 0)?.clip).toBe("wag");
    expect(pickFidget(() => true, 0.999)?.clip).toBe("sit");
    expect(pickFidget((c) => c === "yawn", 0.5)?.clip).toBe("yawn");
    expect(pickFidget(() => false, 0.5)).toBeUndefined();
    expect(restGapMs("rest", 0)).toBeLessThan(restGapMs("sleep", 0));
  });

  it("at rest holds still, then does a short thing when due and goes back to holding", () => {
    const m = model();
    const p = new ClipPlayer(m.root, m.clips, () => 0); // always the first fidget (wag), shortest gap
    p.setState("rest");
    expect(p.tick(0, true)).toBe(true); // first pose
    run(p, 33, 400);
    expect(p.busy).toBe(false);
    expect(m.b.position.x).toBeCloseTo(X.idle);
    expect(p.wakeAt).toBe(restGapMs("rest", 0));
    expect(p.tick(1000, true)).toBe(false); // nothing to draw while holding
    run(p, p.wakeAt!, p.wakeAt! + 600);
    expect(p.busy).toBe(true);
    expect(m.b.position.x).toBeCloseTo(X.wag);
    run(p, p.wakeAt ?? 5600, 9000);
    expect(p.busy).toBe(false);
    expect(m.b.position.x).toBeCloseTo(X.idle);
  });

  it("walks with walk; lies down, then sleeps; gets up (lie_down backwards) before walking again", () => {
    const m = model();
    const p = new ClipPlayer(m.root, m.clips, () => 0.5);
    p.setState("walk");
    run(p, 0, 500);
    expect(m.b.position.x).toBeCloseTo(X.walk);
    expect(p.busy).toBe(true);
    p.setState("sleep");
    run(p, 533, 1200);
    expect(m.b.position.x).toBeCloseTo(X.lie_down);
    run(p, 1233, 3000);
    expect(m.b.position.x).toBeCloseTo(X.sleep);
    expect(p.busy).toBe(false);
    p.setState("walk");
    run(p, 3033, 3600);
    expect(m.b.position.x).toBeCloseTo(X.lie_down); // getting up
    run(p, 3633, 5000);
    expect(m.b.position.x).toBeCloseTo(X.walk);
  });

  it("without motion it holds the pose of its state and asks for nothing more", () => {
    const m = model();
    const p = new ClipPlayer(m.root, m.clips);
    p.setState("sleep");
    expect(p.tick(0, false)).toBe(true);
    expect(m.b.position.x).toBeCloseTo(X.sleep);
    expect(p.tick(5000, false)).toBe(false);
    expect(p.busy).toBe(false);
    p.setState("rest");
    expect(p.tick(6000, false)).toBe(true);
    expect(m.b.position.x).toBeCloseTo(X.idle);
  });

  it("a model with only some clips still works (no sleep: the end of lie_down)", () => {
    const m = model(["walk", "lie_down"]);
    const p = new ClipPlayer(m.root, m.clips);
    p.setState("sleep");
    run(p, 0, 2500);
    expect(m.b.position.x).toBeCloseTo(X.lie_down);
    p.setState("rest");
    run(p, 2533, 4500);
    expect(p.busy).toBe(false);
  });
});
