import { AnimationClip, Bone, BufferGeometry, Float32BufferAttribute, Group, Matrix4, MeshBasicMaterial, Quaternion, QuaternionKeyframeTrack, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { headOf, standing } from "../src/resident-model";
import { ResidentsLayer } from "../src/residents-scene";
import { GENERIC_ROOM } from "../src/room-config";
import type { Resident, Spot } from "../src/residents";

const L = GENERIC_ROOM.size.length, D = GENERIC_ROOM.size.depth;
const LIST: Resident[] = [
  { id: "c", model: "cat" },
  { id: "d", model: "dog", size: 0.5 },
  { id: "p", model: "puppy" },
];
const floor = (x: number, y: number, heading = 0): Spot => ({ x, y, heading, pose: "sit" });

describe("where a resident is, for «Ver de cerca»", () => {
  it("every built-in look has its face ahead of its body and higher, whichever way it looks", () => {
    for (const r of LIST)
      for (const heading of [0, 1.2, -2.5]) {
        const l = new ResidentsLayer(GENERIC_ROOM);
        l.set([r], [floor(2.5, 2, heading)]);
        const f = l.focus(r.id)!;
        const fwd = (f.face[0] - (2.5 - L / 2)) * Math.cos(heading) + (f.face[2] - (2 - D / 2)) * Math.sin(heading);
        expect(fwd, r.id).toBeGreaterThan(0.03);
        expect(f.face[1]).toBeGreaterThan(0.08);
        expect(f.body[0]).toBeCloseTo(2.5 - L / 2, 6);
        expect(Math.cos(f.gaze - heading)).toBeCloseTo(1, 6);
        expect(f.settled).toBe(true);
        expect(f.size).toBeGreaterThan(0.2);
        l.dispose();
      }
  });

  it("goes with it while it walks, and is gone when it is", () => {
    const l = new ResidentsLayer(GENERIC_ROOM);
    l.set([LIST[0]], [floor(1.2, 2)]);
    const from = l.focus("c")!.body[0];
    l.go("c", floor(3.6, 2), true, 0);
    l.update(0);
    l.update(1500);
    const mid = l.focus("c")!;
    expect(mid.body[0]).toBeGreaterThan(from + 0.3);
    expect(Math.abs(mid.gaze)).toBeLessThan(0.6);
    expect(mid.settled).toBe(false);
    l.set([], []);
    expect(l.focus("c")).toBeUndefined();
    l.dispose();
  });

  it("tells where it will be in a moment: on its way, not only straight on", () => {
    const l = new ResidentsLayer(GENERIC_ROOM);
    l.set([LIST[0]], [floor(1.2, 2)]);
    expect(l.focus("c")!.ahead).toEqual([]);
    l.go("c", floor(3.6, 2.6), true, 0);
    const at = (t: number) => (l.resetThrottle(), l.update(t), l.focus("c")!);
    const now = at(1000);
    expect(now.ahead).toHaveLength(2);
    const later = at(1400).body, last = at(1800).body;
    now.ahead[0].forEach((v, i) => expect(v).toBeCloseTo(later[i], 6));
    now.ahead[1].forEach((v, i) => expect(v).toBeCloseTo(last[i], 6));
    l.dispose();
  });

  it("moves on every frame while it is looked at closely, and at half the rate otherwise", () => {
    const draws = (fine: boolean) => {
      const l = new ResidentsLayer(GENERIC_ROOM);
      l.set([LIST[0]], [floor(1.2, 2)]);
      l.setFine(fine);
      l.go("c", floor(3.6, 2), true, 0);
      let n = 0;
      for (let t = 16; t < 1000; t += 16) if (l.update(t).draw) n++;
      l.dispose();
      return n;
    };
    expect(draws(true)).toBe(62);
    expect(draws(false)).toBeLessThan(33);
  });
});

describe("the head of a rigged model", () => {
  const rig = (headName: string) => {
    const root = new Bone();
    root.name = "root";
    const head = new Bone();
    head.name = headName;
    head.position.set(0, 1, 0.5);
    root.add(head);
    const g = new BufferGeometry();
    // two points of the body, two of the head round (0, 1.2, 0.9)
    g.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 0, 0.2, 0, -0.1, 1.2, 0.9, 0.1, 1.2, 0.9], 3));
    g.setAttribute("skinIndex", new Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    g.setAttribute("skinWeight", new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0.9, 0.1, 0, 0], 4));
    const mesh = new SkinnedMesh(g, new MeshBasicMaterial());
    mesh.add(root);
    root.updateMatrixWorld(true);
    mesh.bind(new Skeleton([root, head]), new Matrix4());
    const model = new Group();
    model.add(mesh);
    return { model, head };
  };

  it("is found by the bone's name, in the middle of what that bone moves, and turns with it", () => {
    for (const name of ["head", "Head", "mixamorigHead", "bone_head_01"]) {
      const { model, head } = rig(name);
      const h = headOf(model)!;
      expect(h, name).toBeDefined();
      const at = h(new Vector3());
      expect(at.x).toBeCloseTo(0, 6);
      expect(at.y).toBeCloseTo(1.2, 6);
      expect(at.z).toBeCloseTo(0.9, 6);
      head.rotation.y = Math.PI / 2;
      model.position.set(3, 0, 0);
      const turned = h(new Vector3());
      expect(turned.x).toBeCloseTo(3.4, 6);
      expect(turned.z).toBeCloseTo(0.5, 6);
    }
  });

  it("tells the way its face looks: a head turned back is not the way the body points", () => {
    // a model whose front is its own +x, as the resident's `turn` says
    const { model, head } = rig("head");
    const h = headOf(model, new Vector3(1, 0, 0))!;
    const gaze = new Vector3();
    h(new Vector3(), gaze);
    expect(gaze.x).toBeCloseTo(1, 6);
    head.rotation.y = Math.PI / 2;
    model.rotation.y = Math.PI / 2;
    model.scale.setScalar(0.3);
    h(new Vector3(), gaze);
    expect(gaze.x).toBeCloseTo(-1, 6);
    expect(gaze.length()).toBeCloseTo(1, 6);
  });

  it("its front is the way it looks standing (idle), whatever its bones were saved like", () => {
    const { model, head } = rig("head");
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4);
    const idle = new AnimationClip("idle", 1, [new QuaternionKeyframeTrack("head.quaternion", [0, 1], [...q.toArray(), ...q.toArray()])]);
    const h = standing(model, [idle], () => headOf(model))!;
    expect(head.quaternion.angleTo(new Quaternion())).toBeCloseTo(0, 6); // left as it was
    const gaze = new Vector3();
    head.quaternion.copy(q);
    h(new Vector3(), gaze);
    expect(gaze.z).toBeCloseTo(1, 6);
    expect(standing(model, [], () => 7)).toBe(7);
  });

  it("a model without one has none (its shape is guessed)", () => {
    expect(headOf(rig("bone_7").model)).toBeUndefined();
    expect(headOf(new Group())).toBeUndefined();
  });
});
