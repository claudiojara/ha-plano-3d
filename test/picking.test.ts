import { describe, expect, it } from "vitest";
import { Box3, BoxGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, Texture, Vector3, type Object3D } from "three";
import { resolveDevices } from "../src/devices";
import { DeviceLayer } from "../src/device-scene";
import { pickEntity, type DrawnThing } from "../src/picking";
import { ResidentsLayer } from "../src/residents-scene";
import { GENERIC_ROOM } from "../src/room-config";
import type { RoomSpec } from "../src/room";

const ROOM: RoomSpec = { ...GENERIC_ROOM, furniture: [] };
const TREE = "switch.tree";
const AT: [number, number] = [2.2, 1.9];
const w = (x: number, y: number, z: number) => new Vector3(x - ROOM.size.length / 2, z, y - ROOM.size.depth / 2);

function devices(raw: Parameters<typeof resolveDevices>[0], room = ROOM) {
  const scene = new Group();
  const layer = new DeviceLayer(scene, room, w, new Texture(), new Map());
  layer.setDevices(resolveDevices(raw, room));
  scene.updateMatrixWorld(true);
  return { scene, layer };
}
const tree = (size?: number) => devices({ switches: [{ entity: TREE, position: [...AT, 0], style: "xmas_tree", ...(size ? { size } : {}) }] });

/** the room with a tree and residents standing at the given points */
function scene(pets: { id: string; at: [number, number]; size?: number }[], others: DrawnThing[] = []) {
  const t = tree();
  const layer = new ResidentsLayer(ROOM);
  layer.set(
    pets.map((p) => ({ id: p.id, model: "cat" as const, ...(p.size ? { size: p.size } : {}) })),
    pets.map((p) => ({ x: p.at[0], y: p.at[1], heading: 0, pose: "sit" as const })),
  );
  layer.object.updateMatrixWorld(true);
  /** what a tap picks, looking from room point `from` through room point `to` */
  const tap = (from: [number, number, number], to: [number, number, number]) => {
    const o = w(...from);
    const ray = new Raycaster(o, w(...to).sub(o).normalize());
    return pickEntity(ray, t.layer.hits(), layer.targets(), () => [...t.layer.drawn(), ...others]);
  };
  return { tap };
}
const NORTH: [number, number, number] = [AT[0], -1.5, 0.9]; // looking south at the tree

describe("the tree's tap area", () => {
  const box = (o: Object3D) => new Box3().setFromObject(o, true).getSize(new Vector3());

  it("is as wide as what is drawn (branches and presents), not as its halo", () => {
    const { layer } = tree();
    const s = box(layer.hits()[0]);
    expect(s.x).toBeLessThan(1.4);
    expect(s.z).toBeLessThan(1.4);
    expect(s.y).toBeGreaterThan(1.6);
    expect(s.y).toBeLessThan(1.8);
  });

  it("narrows towards the star like the branches do", () => {
    const { tap } = scene([]);
    const at = (dx: number, z: number) => tap([AT[0] + dx, -1.5, z], [AT[0] + dx, 1, z]);
    expect(at(0, 1.2)).toBe(TREE);
    expect(at(0.5, 0.36)).toBe(TREE); // the widest branches
    expect(at(0.57, 0.33)).toBe(TREE); // a finger's margin beside them
    expect(at(0.5, 1.2)).toBeUndefined(); // the air beside the top
    expect(at(0.75, 0.6)).toBeUndefined();
    expect(at(0, 1.95)).toBeUndefined(); // above the star
    // a present, wherever the tree is turned
    const { layer } = tree();
    const gift = new Box3().setFromObject(layer.drawn()[0].meshes.find((m) => m.parent?.userData.spots)!, true).getCenter(new Vector3());
    const x = gift.x + ROOM.size.length / 2;
    const y = gift.z + ROOM.size.depth / 2;
    expect(tap([x, y, 2.4], [x, y, 0])).toBe(TREE);
    expect(tap([x, -1.5, gift.y], [x, y, gift.y])).toBe(TREE);
  });

  it("follows the presents as Christmas mode adds them", () => {
    const { layer } = tree();
    const usual = box(layer.hits()[0]).x;
    layer.setGifts({ count: 24, opened: false });
    expect(box(layer.hits()[0]).x).toBeGreaterThan(usual);
  });

  it("scales with the tree, and a tiny one keeps a finger-sized target", () => {
    expect(box(tree(0.8).layer.hits()[0]).x).toBeLessThan(box(tree().layer.hits()[0]).x);
    expect(box(tree(0.3).layer.hits()[0]).x).toBeGreaterThan(0.29);
  });
});

describe("the other devices' tap boxes", () => {
  it("fit what is drawn, not the halo, and are never under 30 cm", () => {
    const { layer } = devices({
      climate: [{ entity: "climate.ac", position: [2, 0.05, 2] }],
      switches: [{ entity: "fan.x", position: [1, 1, 0] }, { entity: "switch.plug", position: [3, 1, 0] }],
    });
    const drawn = new Map(layer.drawn().map((d) => [d.entity, d.meshes]));
    expect(layer.hits()).toHaveLength(3);
    for (const hit of layer.hits()) {
      const seen = new Box3();
      for (const m of drawn.get(hit.userData.entity)!) seen.union(new Box3().setFromObject(m));
      const [a, b] = [new Box3().setFromObject(hit).getSize(new Vector3()), seen.getSize(new Vector3())];
      for (const k of ["x", "y", "z"] as const) {
        expect(a[k]).toBeGreaterThan(0.29);
        expect(a[k]).toBeLessThan(Math.max(0.3001, b[k] + 0.15));
      }
    }
  });
});

describe("taps on the residents", () => {
  it("beside the tree, in what used to be its box: the resident", () => {
    const { tap } = scene([{ id: "cat", at: [AT[0] + 0.85, AT[1]] }]);
    expect(tap(NORTH, [AT[0] + 0.85, AT[1], 0.13])).toBe("resident:cat");
  });

  it("in front of the tree: the resident on its body, the tree on the branches around it", () => {
    const { tap } = scene([{ id: "cat", at: [AT[0], AT[1] - 0.8] }]);
    expect(tap(NORTH, [AT[0], AT[1] - 0.8, 0.13])).toBe("resident:cat");
    expect(tap(NORTH, [AT[0], AT[1] - 0.3, 1.1])).toBe(TREE);
    // even inside the resident's finger margin, a tap on a drawn branch is the tree's
    const big = scene([{ id: "cat", at: [AT[0], AT[1] - 0.8], size: 0.8 }]);
    expect(big.tap([AT[0], -1.5, 0.55], [AT[0], AT[1], 0.55])).toBe(TREE);
  });

  it("seen inside the tree's finger margin: still the resident", () => {
    const { tap } = scene([{ id: "cat", at: [AT[0] + 0.6, AT[1] + 0.75] }]);
    // straight past the lowest branches' edge (0.56 + a margin) to the body behind them
    expect(tap([AT[0] + 0.59, -1.5, 0.35], [AT[0] + 0.59, AT[1] + 0.75, 0.1])).toBe("resident:cat");
  });

  it("hidden behind the tree: the tree", () => {
    const { tap } = scene([{ id: "cat", at: [AT[0], AT[1] + 0.8] }]);
    expect(tap([AT[0], -1.5, 0.6], [AT[0], AT[1], 0.5])).toBe(TREE);
    expect(tap(NORTH, [AT[0], AT[1] + 0.8, 0.13])).toBe(TREE);
  });

  it("another drawn thing in front wins too (a lamp's shade)", () => {
    const shade = new Mesh(new BoxGeometry(0.3, 0.3, 0.05), new MeshBasicMaterial());
    shade.position.copy(w(1, 0.5, 0.15));
    shade.updateMatrixWorld(true);
    const cat = { id: "cat", at: [1, 1.2] as [number, number] };
    const tapped = (o: DrawnThing[]) => scene([cat], o).tap([1, -1.5, 0.15], [1, 1.2, 0.13]);
    expect(tapped([])).toBe("resident:cat");
    expect(tapped([{ entity: "light.x", meshes: [shade] }])).toBe("light.x");
  });

  it("keep a finger-sized margin when small, without reaching far when big", () => {
    const { tap } = scene([{ id: "small", at: [0.8, 1], size: 0.24 }, { id: "big", at: [3.8, 1], size: 0.5 }]);
    expect(tap([0.8 + 0.17, -1.5, 0.15], [0.8 + 0.17, 1, 0.15])).toBe("resident:small");
    expect(tap([3.8 + 0.33, -1.5, 0.2], [3.8 + 0.33, 1, 0.2])).toBeUndefined();
  });
});
