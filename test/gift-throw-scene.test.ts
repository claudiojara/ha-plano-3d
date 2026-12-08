import { describe, expect, it } from "vitest";
import { Bone, Group, SkinnedMesh, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SleighLayer } from "../src/sleigh-scene";
import { SLEIGH_MS } from "../src/xmas";
import { handOffset, RELEASE_K, THROW_K } from "../src/gift-throw";

const ROOM = { length: 7.8, depth: 3.3, height: 2.6 };
const VIEW = { camera: [0, 7, 9] as [number, number, number], target: [0, 0, 0] as [number, number, number], right: [1, 0, 0] as [number, number, number], fov: 45, aspect: 1.6 };
const TOP: [number, number, number] = [0.7, 1.6, -0.3];
const LAND = { pos: [0.75, 0, 0.4] as [number, number, number], yaw: 0, scale: 1 };

type Inner = { gift: Group; body: { holder: Group }; hand(): Vector3 };

/** Flies a sleigh frame by frame (`step` ms apart) from `from` to `to` (flight fractions); returns the gift each frame. */
function frames(layer: SleighLayer, from: number, to: number, step: number) {
  const inner = layer as unknown as Inner;
  const out: { k: number; visible: boolean; pos: Vector3; hand: Vector3 }[] = [];
  for (let k = from; k <= to; k += step / SLEIGH_MS) {
    layer.update(k * SLEIGH_MS);
    out.push({ k, visible: inner.gift.visible, pos: inner.gift.position.clone(), hand: inner.hand() });
  }
  return out;
}

function flown() {
  const layer = new SleighLayer(new Group(), new Texture(), ROOM, { coarse: false, minSide: 1000 });
  layer.fly(0, false, VIEW, TOP, LAND);
  return layer;
}

describe("the thrown gift in the flying sleigh (box sleigh: it leaves from the sack)", () => {
  for (const step of [34, 120, 400]) {
    it(`is born at the hand, in world space, on the first frame after the release (frames ${step} ms apart)`, () => {
      const layer = flown();
      const f = frames(layer, THROW_K - 0.02, RELEASE_K + 0.05, step);
      const first = f.find((x) => x.k >= RELEASE_K && x.visible)!;
      expect(first).toBeDefined();
      expect(first.pos.distanceTo(first.hand)).toBeLessThan(0.02);
    });
  }
  it("rides in the hand while the arm winds up (visible from the throw's start)", () => {
    const layer = flown();
    for (const x of frames(layer, THROW_K + 0.001, RELEASE_K - 0.002, 34)) {
      expect(x.visible).toBe(true);
      expect(x.pos.distanceTo(x.hand)).toBeLessThan(0.02);
    }
  });
  it("flies a continuous arc down to the floor spot beside the tree, never jumping between frames", () => {
    const layer = flown();
    const f = frames(layer, THROW_K, RELEASE_K + 4000 / SLEIGH_MS, 34).filter((x) => x.visible);
    for (let i = 1; i < f.length; i++) expect(f[i]!.pos.distanceTo(f[i - 1]!.pos)).toBeLessThan(0.25);
    const last = f[f.length - 1]!.pos;
    expect(Math.hypot(last.x - LAND.pos[0], last.z - LAND.pos[2])).toBeLessThan(1e-3);
    expect(last.y).toBeLessThan(0.1);
    // never far above where it left: no trip up to the ceiling
    const start = f.find((x) => x.k >= RELEASE_K)!.pos;
    for (const x of f) expect(x.pos.y).toBeLessThan(Math.max(start.y, 0) + 0.6);
  });
});

describe("handOffset (the mitten on the model's arm bone)", () => {
  it("is the far end of the vertices skinned to the bone, in the bone's own space", async () => {
    // node:fs without @types/node (the project has none): a dynamic import typed by hand
    const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(u: URL): Uint8Array };
    const glb = fs.readFileSync(new URL("../assets/ha-plano-3d-sleigh.glb", import.meta.url));
    return new Promise<void>((done, fail) => {
      new GLTFLoader().parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer, "", (gltf) => {
        try {
          const scene = gltf.scene;
          scene.updateMatrixWorld(true);
          const bone = scene.getObjectByName("arm_r") as Bone;
          // the team mesh is split by material: the mitten is in one of its primitives
          let mesh: SkinnedMesh | undefined;
          let off: Vector3 | undefined;
          scene.traverse((o) => {
            const m = o as SkinnedMesh;
            if (!off && m.isSkinnedMesh && m.skeleton.bones.includes(bone)) off = handOffset((mesh = m), bone);
          });
          expect(off).toBeDefined();
          // in the rest pose the mitten sits ~0.3 model units from the shoulder, ahead (+x) and a bit lower
          const shoulder = bone.getWorldPosition(new Vector3());
          const hand = bone.localToWorld(off!.clone());
          const d = hand.clone().sub(shoulder);
          const meshScale = mesh!.matrixWorld.getMaxScaleOnAxis();
          expect(d.length() / meshScale).toBeGreaterThan(0.2);
          expect(d.length() / meshScale).toBeLessThan(0.4);
          done();
        } catch (e) {
          fail(e);
        }
      }, fail);
    });
  });
});
