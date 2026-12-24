import { AnimationClip, Group, Object3D, VectorKeyframeTrack } from "three";
import { describe, expect, it } from "vitest";
import { ClipPlayer, hasResidentClips, pickFidget, restGapMs } from "../src/resident-clips";

// each clip moves bone "b" to its own x, so the pose shows which clip is on
const X: Record<string, number> = { walk: 1, idle: 2, wag: 3, laugh: 4, yawn: 5, sit: 6, lie_down: 7, sleep: 8, look: 9, gas: 10 };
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
    // passing gas is only done when told to
    for (let r = 0; r < 1; r += 0.01) expect(pickFidget(() => true, r)?.clip).not.toBe("gas");
    expect(pickFidget((c) => c === "gas", 0.5)).toBeUndefined();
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

describe("resident clips: orders from the panel", () => {
  it("plays an order now, cutting a fidget short, then holds again; acting until it ends", () => {
    const m = model();
    const p = new ClipPlayer(m.root, m.clips, () => 0);
    p.setState("rest");
    run(p, 0, 300);
    expect(p.perform("laugh")).toBe(true);
    expect(p.acting).toBe(true);
    run(p, 333, 700);
    expect(m.b.position.x).toBeCloseTo(X.laugh);
    expect(p.acting).toBe(true);
    run(p, 733, 2000);
    expect(p.acting).toBe(false);
    expect(m.b.position.x).toBeCloseTo(X.idle);
    expect(p.perform("fly")).toBe(false);
    expect(p.perform("gas")).toBe(true);
    run(p, 2033, 2500);
    expect(m.b.position.x).toBeCloseTo(X.gas);
    run(p, 2533, 4000);
    expect(p.acting).toBe(false);
  });

  it("an order to a sleeping resident waits until the card wakes it; then it gets up and does it", () => {
    const m = model();
    const p = new ClipPlayer(m.root, m.clips, () => 0.5);
    p.setState("sleep");
    run(p, 0, 3000);
    expect(m.b.position.x).toBeCloseTo(X.sleep);
    p.perform("wag");
    run(p, 3033, 4000);
    expect(m.b.position.x).toBeCloseTo(X.sleep); // still asleep
    p.setState("rest");
    run(p, 4033, 4600);
    expect(m.b.position.x).toBeCloseTo(X.lie_down); // getting up
    run(p, 4633, 6200);
    expect(m.b.position.x).toBeCloseTo(X.wag);
  });

  it("sitting: the still pose is the sit clip's, and so is its only fidget", () => {
    const m = model();
    const p = new ClipPlayer(m.root, m.clips, () => 0); // the first fidget would be wag
    p.setState("rest");
    run(p, 0, 300);
    p.setSitting(true);
    run(p, 333, 900);
    expect(m.b.position.x).toBeCloseTo(X.sit);
    run(p, p.wakeAt!, p.wakeAt! + 500);
    expect(m.b.position.x).toBeCloseTo(X.sit);
    p.setSitting(false);
    run(p, 20000, 21000);
    expect(m.b.position.x).toBeCloseTo(X.idle);
  });

  it("without motion an order is dropped and the pose taken at once", () => {
    const m = model();
    const p = new ClipPlayer(m.root, m.clips);
    p.setState("rest");
    p.perform("wag");
    p.setSitting(true);
    expect(p.tick(0, false)).toBe(true);
    expect(p.acting).toBe(false);
    expect(m.b.position.x).toBeCloseTo(X.sit);
  });
});

describe("leaping (jump_up, jump_down)", () => {
  // the leap clips move the bone from 100 (up) or 200 (down) by one unit per second, so the pose tells the time in the clip
  const ramp = (name: string, x: number) => new AnimationClip(name, 1.2, [new VectorKeyframeTrack("b.position", [0, 1.2], [x, 0, 0, x + 1.2, 0, 0])]);
  const leaper = (names: string[]) => {
    const m = model(["walk", "idle", "sit", "lie_down", "sleep"]);
    if (names.includes("jump_up")) m.clips.push(ramp("jump_up", 100));
    if (names.includes("jump_down")) m.clips.push(ramp("jump_down", 200));
    return { ...m, p: new ClipPlayer(m.root, m.clips, () => 0.5) };
  };
  const walking = (names: string[]) => {
    const m = leaper(names);
    m.p.setState("walk");
    run(m.p, 0, 500);
    return m;
  };
  /** plays the leap from fraction `a` to `b` in `ms`, from time `t0`; returns the last time */
  const leap = (p: ClipPlayer, up: boolean, a: number, b: number, ms: number, t0: number) => {
    let t = t0;
    for (; t <= t0 + ms; t += 33) {
      p.setLeap({ k: a + ((b - a) * (t - t0)) / ms, up });
      p.tick(t, true);
    }
    return t;
  };

  it("shows the clip of its direction at the fraction the card says, whatever each part takes", () => {
    for (const [up, x] of [[true, 100], [false, 200]] as const) {
      const { p, b } = walking(["jump_up", "jump_down"]);
      expect(p.leapClip(up)).toBe(up ? "jump_up" : "jump_down");
      let t = leap(p, up, 0, 0.3, 360, 533);
      p.setLeap({ k: 0.3, up });
      p.tick(t, true);
      expect(b.position.x).toBeCloseTo(x + 0.36, 2);
      t = leap(p, up, 0.3, 0.7, 900, t + 33);
      p.setLeap({ k: 0.7, up });
      p.tick(t, true);
      expect(b.position.x).toBeCloseTo(x + 0.84, 2);
      expect(p.busy).toBe(true);
    }
  });

  it("goes back to walking, or to its still pose, once it has landed", () => {
    for (const state of ["walk", "rest"] as const) {
      const { p, b } = walking(["jump_up", "jump_down"]);
      const t = leap(p, true, 0, 1, 1265, 533);
      p.setLeap(undefined);
      p.setState(state);
      run(p, t, t + 600);
      expect(b.position.x).toBeCloseTo(state === "walk" ? X.walk : X.idle);
    }
  });

  it("without the clip of that direction it stands in its still pose, and says so", () => {
    const { p, b } = walking(["jump_up"]);
    expect(p.leapClip(true)).toBe("jump_up");
    expect(p.leapClip(false)).toBeUndefined();
    leap(p, false, 0, 0.6, 700, 533);
    expect(b.position.x).toBeCloseTo(X.idle);
  });

  it("seeking (video mode), back or far ahead, shows the exact pose at once", () => {
    const { p, b } = walking(["jump_up", "jump_down"]);
    const t = leap(p, true, 0, 1, 1265, 533);
    p.setLeap({ k: 0.25, up: true });
    p.tick(t - 900, true);
    expect(b.position.x).toBeCloseTo(100.3, 4);
    p.setLeap({ k: 0.9, up: true });
    p.tick(t + 60_000, true);
    expect(b.position.x).toBeCloseTo(101.08, 4);
    p.setLeap(undefined); // back to before the leap: walking, not half a leap
    p.setState("walk");
    p.tick(400, true);
    expect(b.position.x).toBeCloseTo(X.walk);
  });

  it("asleep, it says how long getting up takes; the leap never plays the lying pose", () => {
    const { p, b } = leaper(["jump_down"]);
    expect(p.riseMs).toBe(0);
    p.setState("sleep");
    run(p, 0, 4000);
    expect(p.riseMs).toBeCloseTo(1400);
    p.setState("walk");
    leap(p, false, 0.3, 0.7, 500, 4033);
    expect(b.position.x).toBeGreaterThan(200);
  });

  it("without motion there is no leap: the still pose of its state", () => {
    const { p, b } = leaper(["jump_up"]);
    p.setState("rest");
    p.setLeap({ k: 0.5, up: true });
    p.tick(0, false);
    expect(b.position.x).toBeCloseTo(X.idle);
  });
});

describe("getting up", () => {
  // lie_down moves the bone from 0 (standing) to 1.4 (lying), sleep stays at 1.4 and idle at 0: the pose tells the frame
  const track = (name: string, secs: number, a: number, b: number) => new AnimationClip(name, secs, [new VectorKeyframeTrack("b.position", [0, secs], [a, 0, 0, b, 0, 0])]);
  const lier = () => {
    const root = new Group();
    const b = new Object3D();
    b.name = "b";
    root.add(b);
    return { b, p: new ClipPlayer(root, [track("idle", 1, 0, 0), track("walk", 1, 0, 0), track("sit", 1, 0, 0), track("sleep", 4, 1.4, 1.4), track("lie_down", 1.4, 0, 1.4)], () => 0.5) };
  };

  it("always plays lie_down backwards, whatever it is told to do next", () => {
    for (const next of ["walk", "rest", "sit", "perform"] as const) {
      const { p, b } = lier();
      p.setState("sleep");
      run(p, 0, 3000);
      expect(b.position.x).toBeCloseTo(1.4);
      expect(p.riseMs).toBeCloseTo(1400);
      p.setState(next === "walk" ? "walk" : "rest");
      if (next === "sit") p.setSitting(true);
      if (next === "perform") p.perform("sit");
      run(p, 3033, 3033 + 700);
      expect(b.position.x).toBeGreaterThan(0.6);
      expect(b.position.x).toBeLessThan(0.8);
      expect(p.riseMs).toBeGreaterThan(600); // what is left of it
      expect(p.riseMs).toBeLessThan(800);
      run(p, 3766, 5200);
      expect(b.position.x).toBeCloseTo(0);
      expect(p.riseMs).toBe(0);
    }
  });

  it("told to get up while it is still lying down, it goes back from where it is", () => {
    const { p, b } = lier();
    p.setState("sleep");
    run(p, 0, 594);
    const x = b.position.x;
    expect(x).toBeGreaterThan(0.4);
    expect(p.riseMs).toBeCloseTo(x * 1000, -1);
    p.setState("walk");
    p.tick(627, true);
    expect(Math.abs(b.position.x - x)).toBeLessThan(0.07);
    p.tick(660, true);
    expect(b.position.x).toBeLessThan(x);
    run(p, 693, 1300);
    expect(p.riseMs).toBe(0);
  });
});
