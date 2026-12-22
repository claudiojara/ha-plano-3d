/**
 * The stage 3 devices in 3D, cheap on purpose: a few Lambert boxes per device, no lights of their own (the
 * scene keeps its light count constant), a soft additive sprite as the only "effect". Nothing runs at rest:
 * a blind, a curtain or a door moves for MOVE_MS when its state changes, a fan spins for a short burst after
 * it is switched (and while its panel is open), and then the loop stops again.
 *
 * Devices on a wall (blinds, curtains, door and window leaves) fade with that wall when the camera cuts it
 * away, but only down to GHOST_FADE: a closed blind or an open door still reads over the cutaway.
 */
import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Texture,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CLIMATE_COLORS, domainOf, icicleBulbs, STAR_COLORS, STRING_COLORS, stringBulbs, WARM_WHITE, easeInOut, FAN_SPIN_MS, FAN_STOP_MS, fanSpeed, furnitureTop, leafTravel, MOVE_MS, openingOf, slideLeaves, type DeviceConfig, type DeviceVisual } from "./devices";
import type { Opening, RoomSpec, WallName } from "./room";
import type { RoomPosition } from "./types";
import { bounceScale, BOUNCE_MS } from "./feedback";
import { bulbLevel, FAST_SPEED, stepMs, type PulseMode } from "./pulse";
import { drawnMeshes, type DrawnThing } from "./picking";
import { reindeerPose } from "./reindeer-wave";
import { THROW_SPOT } from "./gift-throw";
import { GIFT_COLORS, giftBoxes, giftLayout, RIBBON_COLORS, treeScale, type GiftBox, type Gifts, type GiftSpot } from "./xmas";

/** how far a device on a cut-away wall fades (the wall itself goes to 0.07) */
export const GHOST_FADE = 0.3;

type FadeMat = Material & { opacity: number };
type WorldOf = (x: number, y: number, z: number) => Vector3;

interface DeviceRig {
  cfg: DeviceConfig;
  root: Group;
  /** outline targets */
  parts: Mesh[];
  hit: Mesh;
  anchor: Vector3;
  wall?: WallName;
  mats: { m: FadeMat; base: number }[];
  /** room fills this device replaces (a door's leaf, a window's glass, the decorative curtains): hidden while it exists */
  hidden: Object3D[];
  /** what `amount` means is up to `apply` (covered, open, on) */
  shown: number;
  move?: { from: number; to: number; start: number };
  apply: (amount: number) => void;
  visual?: DeviceVisual;
  led?: MeshBasicMaterial;
  glow?: Sprite;
  /** fans: the blades, their axis, and the current spin burst */
  blades?: Object3D;
  axis?: "y" | "z";
  spin?: { on: boolean; start: number };
  spinLast?: number;
  bounce?: number;
  /** the rig's resting scale (a fan or a tree on furniture is drawn smaller) */
  baseScale?: number;
  /** a non-uniform resting scale (a tree with `size`), kept through the tap bounce; wins over baseScale */
  baseScaleXYZ?: [number, number, number];
  /** `style: xmas_tree` / `xmas_lights`: the switch's string lights and the last twinkle step drawn */
  tree?: Twinkle;
  /** `style: xmas_tree`: the presents under it (rebuilt when Christmas mode or the day changes) */
  gifts?: Group;
  /** the tap box is set once when built (outdoor lights span the house: not their bounding box) */
  fixedHit?: boolean;
}

/** One group of bulbs (or stars) drawn as an InstancedMesh: each one's lit colour and twinkle phase. */
interface Lamps {
  mesh: InstancedMesh;
  colors: Color[];
  phase: number[];
  /** halos of its own (lamps on a moving part: the roof reindeer), instead of the rig's shared ones */
  halo?: Points;
  /** the roof reindeer's bulbs: they twinkle harder while it greets the sleigh */
  wave?: boolean;
}

interface Twinkle {
  lamps: Lamps[];
  /** a soft additive halo per lamp (one Points draw, in the lamps' order), hidden while the lights are off */
  halos: Points;
  /** what else lights up with them (the tree's star, the reindeer's frame) */
  extra?: (on: boolean, t: number, twinkling: boolean) => void;
  step: number;
}

/** sRGB colours of the tree's bulbs (a classic multicolour string) */
const BULB_COLORS = [0xff3b30, 0xffc845, 0x3d8bff, 0x4cff7a, 0xff5ad8, 0xfff1d0];

/** Lambert, flat; a faint emissive of its own colour so a white unit still reads as white in a dark room */
const lambert = (color: number | string, o: { transparent?: boolean; opacity?: number; glass?: boolean } = {}) => {
  const m = new MeshLambertMaterial({ color, emissive: new Color(color).multiplyScalar(0.12), flatShading: true, transparent: !!o.transparent, opacity: o.opacity ?? 1 });
  if (o.glass) m.userData.blueprint = "glass"; // style: blueprint draws it almost clear
  return m;
};

/** room-coordinate directions (x east, y south, z up) to world (x, y up, z south) */
const dirW = (d: RoomPosition) => new Vector3(d[0], d[2], d[1]);

/** A wall's opening in room coordinates: the point at (u along the wall, v up, d into the room) and its inward normal. */
function wallFrame(room: RoomSpec, wall: WallName): { at: (u: number, v: number, d: number) => RoomPosition; inward: RoomPosition; along: RoomPosition } {
  const { length: L, depth: D } = room.size;
  switch (wall) {
    case "north":
      return { at: (u, v, d) => [u, d, v], inward: [0, 1, 0], along: [1, 0, 0] };
    case "south":
      return { at: (u, v, d) => [u, D - d, v], inward: [0, -1, 0], along: [1, 0, 0] };
    case "east":
      return { at: (u, v, d) => [L - d, u, v], inward: [-1, 0, 0], along: [0, 1, 0] };
    default:
      return { at: (u, v, d) => [d, u, v], inward: [1, 0, 0], along: [0, 1, 0] };
  }
}

/** The wall nearest to a point, and the point moved onto it. */
function nearestWall(room: RoomSpec, [x, y]: RoomPosition): { wall: WallName; u: number } {
  const { length: L, depth: D } = room.size;
  const d: [WallName, number, number][] = [
    ["north", y, x],
    ["south", D - y, x],
    ["west", x, y],
    ["east", L - x, y],
  ];
  d.sort((a, b) => a[1] - b[1]);
  return { wall: d[0][0], u: d[0][2] };
}

/** A window you can tap for its panel («Sol hoy»): an invisible box over the glass, and where its popover points. */
interface WindowHit {
  wall: WallName;
  hit: Mesh;
  anchor: Vector3;
  /** the box over the glass as built, and the way into the room (the top view deepens it inwards) */
  pos: Vector3;
  scale: Vector3;
  inward: Vector3;
}

/** depth (m) of a window's tap box: thin over the glass in 3D; deeper into the room in the top view, where the glass is edge-on */
const WINDOW_HIT_DEPTH = 0.16;
const WINDOW_HIT_DEPTH_TOP = 0.7;

/** a tree's widest branches: their radius and height (m, before its scale) */
const TREE_R = 0.56;
const TREE_Y = 0.34;

export class DeviceLayer {
  private rigs = new Map<string, DeviceRig>();
  /** the roof reindeer's moving parts (xmas_lights with `reindeer`), posed while it greets the sleigh */
  private deer?: { rig: DeviceRig; rear: Group; leg: Group; head: Group };
  private deerGlow = 0;
  private deerPosed = false;
  private windows = new Map<string, WindowHit>();
  private top = false;
  private group = new Group();
  private wallFades = new Map<WallName, number>();
  private last = 0;
  /** the video mode jumps its clock (back too): the next tick is not held back by the ~30 fps throttle */
  resetThrottle() {
    this.last = -Infinity;
  }
  private spinMotion = true;
  private moveMotion = true;
  /** the panes of windows drawn by a sensor or a blind: the scene tints them like the room's own glass (room.light: bright) */
  readonly glass: (MeshLambertMaterial | MeshStandardMaterial)[] = [];
  private pane(): MeshLambertMaterial | MeshStandardMaterial {
    // a bright room keeps its glass glossy (the panes catch the sun and the lamps, like the room's own windows)
    const m =
      this.room.light === "bright"
        ? new MeshStandardMaterial({ color: 0x24344c, emissive: 0x0e1a2c, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.75 })
        : lambert(0x2c3e58, { transparent: true, opacity: 0.55 });
    m.userData.blueprint = "glass"; // style: blueprint draws it almost clear
    this.glass.push(m);
    return m;
  }
  /** the fan whose panel is open: it spins while it is on (motion allowed) */
  private spinning?: string;

  constructor(
    scene: Object3D,
    private readonly room: RoomSpec,
    private readonly w: WorldOf,
    private readonly glowTex: Texture,
    /** fills and decorative curtains of each opening, by `${wall}:${index}` (the scene keeps them) */
    private readonly fills: Map<string, { fill: Mesh; curtains: Mesh[]; stub?: Mesh }>,
  ) {
    this.group.name = "devices";
    scene.add(this.group);
  }

  // ---------- build ----------

  setDevices(devices: DeviceConfig[]) {
    this.clear();
    for (const cfg of devices) {
      const rig = this.build(cfg);
      if (!rig) continue;
      this.rigs.set(cfg.entity, rig);
      this.group.add(rig.root);
      rig.apply(0);
      rig.shown = 0;
      this.fitHit(rig);
      this.applyFade(rig);
    }
  }

  private build(cfg: DeviceConfig): DeviceRig | undefined {
    const root = new Group();
    const hit = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ visible: false }));
    hit.userData.entity = cfg.entity;
    this.group.add(hit);
    const rig: DeviceRig = { cfg, root, parts: [], hit, anchor: new Vector3(), mats: [], hidden: [], shown: 0, apply: () => {} };
    const add = (geo: BufferGeometry, mat: Material, parent: Object3D = root, outline = true) => {
      const m = new Mesh(geo, mat);
      m.raycast = () => {};
      parent.add(m);
      if (outline) rig.parts.push(m);
      if ("opacity" in mat) rig.mats.push({ m: mat as FadeMat, base: (mat as FadeMat).opacity });
      return m;
    };
    if (cfg.kind === "cover" && cfg.opening) this.buildCover(rig, add);
    else if (cfg.kind === "opening" && cfg.opening) this.buildLeaf(rig, add);
    else if (cfg.kind === "climate") this.buildClimate(rig, add);
    else if (cfg.kind === "switch") this.buildSwitch(rig, add);
    else return undefined;
    return rig;
  }

  /**
   * The tap target: the device's box as drawn now, a little bigger (min 0.3 m). Blinds and leaves refit as they
   * move, so a blind half down leaves the glass below it to the window's sensor, and an open door is tapped where it is.
   */
  private fitHit(rig: DeviceRig) {
    if (rig.fixedHit) return;
    if (rig.gifts) return this.fitTree(rig);
    rig.root.updateMatrixWorld(true);
    const box = new Box3();
    rig.root.traverse((o) => {
      if ((o as Mesh).isMesh) box.union(new Box3().setFromObject(o)); // not its halo (a sprite wider than the thing)
    });
    const size = box.getSize(new Vector3()).addScalar(0.1);
    rig.hit.scale.set(Math.max(size.x, 0.3), Math.max(size.y, 0.3), Math.max(size.z, 0.3));
    box.getCenter(rig.hit.position);
  }

  /**
   * A tree's tap target follows what is drawn: the pot, a cone along the branches up to the star, and a box per
   * present, all with a finger's margin (min 0.3 m across).
   */
  private fitTree(rig: DeviceRig) {
    const k = rig.baseScaleXYZ ?? [1, 1, 1];
    const m = Math.max(0.05, 0.15 - TREE_R * k[0]) / k[0];
    const my = 0.05 / k[1];
    const profile: [number, number][] = [
      [0, 0],
      [0.2 + m, 0],
      [0.2 + m, TREE_Y - my],
      [TREE_R + m, TREE_Y - my],
      [0.075 + m, 1.54],
      [0.075 + m, 1.7 + my],
      [0, 1.7 + my],
    ];
    const parts: BufferGeometry[] = [new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 18)];
    rig.gifts!.updateMatrix();
    const g = rig.gifts!.scale;
    for (const s of (rig.gifts!.userData.spots ?? []) as GiftSpot[])
      parts.push(new BoxGeometry(s.w + 0.05 / g.x, s.h + 0.05 / g.y, s.d + 0.05 / g.z).rotateY(s.rot).translate(s.x, s.y + s.h / 2, s.z).applyMatrix4(rig.gifts!.matrix));
    const merged = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    rig.hit.geometry.dispose();
    rig.hit.geometry = merged;
    (rig.hit.material as Material).side = DoubleSide;
    rig.hit.position.copy(rig.root.position);
    rig.hit.rotation.copy(rig.root.rotation);
    rig.hit.scale.set(...k);
  }

  private hide(rig: DeviceRig, o: Object3D | undefined) {
    if (!o) return;
    o.visible = false;
    rig.hidden.push(o);
  }

  /** A roller blind (fabric down from a roller box) or two curtains closing from the sides, just inside the window. */
  private buildCover(rig: DeviceRig, add: (g: BufferGeometry, m: Material, p?: Object3D, outline?: boolean) => Mesh) {
    const ref = rig.cfg.opening!;
    const o = openingOf(this.room, ref)!;
    const f = wallFrame(this.room, ref.wall);
    rig.wall = ref.wall;
    const W = o.u1 - o.u0 + 0.08;
    const top = o.v1 + 0.06;
    const mid = (o.u0 + o.u1) / 2;
    const n = dirW(f.inward);
    rig.root.position.copy(this.w(...f.at(mid, top, 0.08)));
    rig.root.rotation.y = Math.atan2(n.x, n.z); // local z: into the room
    rig.anchor.copy(this.w(...f.at(mid, (o.v0 + o.v1) / 2, 0.12)));
    if (rig.cfg.style === "curtain") {
      const parts = this.fills.get(`${ref.wall}:${ref.index}`);
      for (const c of parts?.curtains ?? []) this.hide(rig, c);
      const bottom = Math.max(0.02, o.v0 - 0.15);
      const hp = top + 0.04 - bottom;
      const cloth = lambert(0xc9b28f, { transparent: true, opacity: 0.95 });
      add(new BoxGeometry(W + 0.34, 0.025, 0.025), lambert(0x6d655b), rig.root).position.set(0, 0.06, 0);
      const panel = () => {
        const g = new BoxGeometry(1, hp, 0.035);
        return add(g, cloth);
      };
      const left = panel();
      const right = panel();
      const open = 0.22;
      const closed = W / 2 + 0.12;
      rig.apply = (k) => {
        const width = open + (closed - open) * k;
        const y = (bottom - top + 0.04) / 2;
        left.scale.x = width;
        right.scale.x = width;
        left.position.set(-W / 2 - 0.15 + width / 2, y + 0.04, 0);
        right.position.set(W / 2 + 0.15 - width / 2, y + 0.04, 0.012);
      };
    } else {
      const Hmax = o.v1 - o.v0 + 0.08;
      add(new BoxGeometry(W + 0.04, 0.09, 0.09), lambert(0xf0eee8));
      const fabricGeo = new BoxGeometry(W, 1, 0.012);
      fabricGeo.translate(0, -0.5, 0);
      const fabric = add(fabricGeo, lambert(0x9aa7b0, { transparent: true, opacity: 0.97 }));
      fabric.position.y = -0.04;
      const bar = add(new BoxGeometry(W + 0.01, 0.025, 0.03), lambert(0x9a958c));
      rig.apply = (k) => {
        const h = Hmax * k;
        fabric.visible = h > 0.004;
        fabric.scale.y = Math.max(h, 0.001);
        bar.position.y = -0.04 - h - 0.012;
      };
    }
  }

  /** A door leaf or a window sash on its hinge (the opening's `from` side), swinging into the room; or two sliding leaves. */
  private buildLeaf(rig: DeviceRig, add: (g: BufferGeometry, m: Material, p?: Object3D, outline?: boolean) => Mesh) {
    const ref = rig.cfg.opening!;
    const o: Opening = openingOf(this.room, ref)!;
    const f = wallFrame(this.room, ref.wall);
    rig.wall = ref.wall;
    const parts = this.fills.get(`${ref.wall}:${ref.index}`);
    this.hide(rig, parts?.fill);
    this.hide(rig, parts?.stub);
    if (rig.cfg.opens === "slide") return this.buildSlide(rig, add, o, f);
    const width = o.u1 - o.u0;
    const h = o.v1 - o.v0;
    const door = ref.type === "door";
    const hinge = this.w(...f.at(o.u0 + 0.01, o.v0, 0.02));
    const along = dirW(f.along);
    const n = dirW(f.inward);
    const r0 = Math.atan2(-along.z, along.x); // local x: along the wall, towards the other jamb
    const s = Math.sign(along.z * n.x - along.x * n.z) || 1; // positive turn moves local x towards the room
    const max = door ? (80 * Math.PI) / 180 : (35 * Math.PI) / 180;
    rig.root.position.copy(hinge);
    const lw = width - 0.02;
    if (door) {
      const g = new BoxGeometry(lw, h - 0.01, 0.04);
      g.translate(lw / 2, (h - 0.01) / 2, 0);
      const tint = this.room.doorColor ?? 0x9c7a55;
      add(g, lambert(tint));
      // its foot, up to the height the walls are cut to, stays solid while its wall fades (like the wall's stub)
      const foot = Math.min((this.room.cutHeight ?? 0.16) - o.v0, h - 0.01);
      if (foot > 0.01) {
        const fm = new Mesh(new BoxGeometry(lw, foot, 0.044).translate(lw / 2, foot / 2, 0), lambert(tint));
        fm.raycast = () => {};
        rig.root.add(fm);
        rig.parts.push(fm);
      }
      // two raised panels on each face, a shade darker (a panelled door, like the room's own leaf)
      const m = 0.1;
      const panels: BufferGeometry[] = [];
      const lh = h - 0.01;
      for (const [y0, y1] of [[0.12, lh * 0.45], [lh * 0.52, lh - 0.12]]) {
        if (y1 - y0 < 0.1 || lw - 2 * m < 0.1) continue;
        for (const z of [-0.024, 0.024]) panels.push(new BoxGeometry(lw - 2 * m, y1 - y0, 0.01).translate(lw / 2, (y0 + y1) / 2, z));
      }
      if (panels.length) {
        add(mergeGeometries(panels), lambert(new Color(tint).multiplyScalar(0.82).getHex()), rig.root, false);
        panels.forEach((b) => b.dispose());
      }
      const handle = new BoxGeometry(0.1, 0.025, 0.11);
      handle.translate(lw - 0.09, 1.0 - o.v0, 0);
      add(handle, lambert(0x8f8b85), rig.root, false);
    } else {
      // frame bars and a pane
      const frame = lambert(0xe8e4dc);
      const t = 0.05;
      const bars: BufferGeometry[] = [
        new BoxGeometry(lw, t, 0.05).translate(lw / 2, t / 2, 0),
        new BoxGeometry(lw, t, 0.05).translate(lw / 2, h - t / 2, 0),
        new BoxGeometry(t, h, 0.05).translate(t / 2, h / 2, 0),
        new BoxGeometry(t, h, 0.05).translate(lw - t / 2, h / 2, 0),
      ];
      add(mergeGeometries(bars), frame);
      bars.forEach((b) => b.dispose());
      const pane = new BoxGeometry(lw - 2 * t, h - 2 * t, 0.012);
      pane.translate(lw / 2, h / 2, 0);
      add(pane, this.pane(), rig.root, false);
    }
    rig.anchor.copy(this.w(...f.at((o.u0 + o.u1) / 2, o.v0 + h * (door ? 0.55 : 0.5), 0.15)));
    rig.apply = (k) => {
      rig.root.rotation.y = r0 + s * max * leafTravel(rig.cfg, k);
    };
  }

  /**
   * A sliding window or patio door: two framed leaves inside the wall's thickness, the fixed one on the `to` side
   * (outer track) and the moving one (inner track, with a pull) sliding from the `from` side over it.
   */
  private buildSlide(rig: DeviceRig, add: (g: BufferGeometry, m: Material, p?: Object3D, outline?: boolean) => Mesh, o: Opening, f: ReturnType<typeof wallFrame>) {
    const door = rig.cfg.opening!.type === "door";
    const width = o.u1 - o.u0;
    const h = o.v1 - o.v0 - 0.01;
    const along = dirW(f.along);
    const r0 = Math.atan2(-along.z, along.x); // local x: along the wall, towards the `to` jamb
    const frame = lambert(door ? 0x8f8b85 : 0xe8e4dc);
    const glass = this.pane();
    const t = door ? 0.06 : 0.045;
    const sash = (lw: number, pull: boolean): Group => {
      const g = new Group();
      g.rotation.y = r0;
      rig.root.add(g);
      const bars: BufferGeometry[] = [
        new BoxGeometry(lw, t, 0.03).translate(0, -h / 2 + t / 2, 0),
        new BoxGeometry(lw, t, 0.03).translate(0, h / 2 - t / 2, 0),
        new BoxGeometry(t, h, 0.03).translate(-lw / 2 + t / 2, 0, 0),
        new BoxGeometry(t, h, 0.03).translate(lw / 2 - t / 2, 0, 0),
      ];
      add(mergeGeometries(bars), frame, g);
      bars.forEach((b) => b.dispose());
      add(new BoxGeometry(lw - 2 * t, h - 2 * t, 0.01), glass, g, false);
      if (pull) {
        // a vertical pull on the room side of the moving leaf's free edge
        const p = new BoxGeometry(0.025, Math.min(0.3, h * 0.25), 0.025);
        p.translate(-lw / 2 + t / 2, door ? 1.0 - o.v0 - h / 2 : 0, 0.025);
        add(p, lambert(0x6d655b), g, false);
      }
      return g;
    };
    const { fixed, moving } = slideLeaves(width, 0);
    const lw = fixed[1] - fixed[0];
    const vMid = o.v0 + 0.005 + h / 2;
    // the wall spans d = -T..0 (T = 0.1): fixed leaf on the outer track, moving leaf on the inner one
    const fixedLeaf = sash(lw, false);
    fixedLeaf.position.copy(this.w(...f.at(o.u0 + (fixed[0] + fixed[1]) / 2, vMid, -0.07)));
    const movingLeaf = sash(moving[1] - moving[0], true);
    rig.anchor.copy(this.w(...f.at((o.u0 + o.u1) / 2, o.v0 + (o.v1 - o.v0) * (door ? 0.55 : 0.5), 0.15)));
    rig.apply = (k) => {
      const m = slideLeaves(width, leafTravel(rig.cfg, k)).moving;
      movingLeaf.position.copy(this.w(...f.at(o.u0 + (m[0] + m[1]) / 2, vMid, -0.03)));
    };
  }

  /** A wall split unit (ac) or a floor heater against the nearest wall, or an indicator on a piece of furniture. */
  private buildClimate(rig: DeviceRig, add: (g: BufferGeometry, m: Material, p?: Object3D, outline?: boolean) => Mesh) {
    const led = new MeshBasicMaterial({ color: 0x40444c, toneMapped: false });
    rig.led = led;
    if (rig.cfg.furniture) {
      this.buildPuck(rig, add, led);
    } else {
      const p = rig.cfg.position!;
      const { wall, u } = nearestWall(this.room, p);
      const f = wallFrame(this.room, wall);
      const n = dirW(f.inward);
      rig.wall = wall;
      const ac = rig.cfg.unit !== "heater";
      if (ac) {
        rig.root.position.copy(this.w(...f.at(u, p[2], 0.11)));
        add(new BoxGeometry(0.86, 0.27, 0.2), lambert(0xeeeeea));
        const vent = new BoxGeometry(0.7, 0.03, 0.012);
        vent.translate(0, -0.09, 0.1);
        add(vent, lambert(0x3a3d42), rig.root, false);
        const l = new BoxGeometry(0.07, 0.014, 0.006);
        l.translate(0.32, 0.05, 0.102);
        add(l, led, rig.root, false);
        rig.anchor.copy(this.w(...f.at(u, p[2], 0.25)));
      } else {
        const h = 0.55;
        rig.root.position.copy(this.w(...f.at(u, p[2] + 0.12 + h / 2, 0.07)));
        const fins: BufferGeometry[] = [];
        for (let i = 0; i < 7; i++) fins.push(new BoxGeometry(0.075, h, 0.1).translate(-0.3 + i * 0.1, 0, 0));
        add(mergeGeometries(fins), lambert(0xe9e6df));
        fins.forEach((g) => g.dispose());
        const l = new BoxGeometry(0.05, 0.012, 0.012);
        l.translate(0.3, h / 2 + 0.007, 0.03);
        add(l, led, rig.root, false);
        rig.anchor.copy(this.w(...f.at(u, p[2] + 0.12 + h + 0.12, 0.1)));
      }
      rig.root.rotation.y = Math.atan2(n.x, n.z);
      rig.glow = this.glow(rig.root, ac ? new Vector3(0, -0.32, 0.32) : new Vector3(0, 0.4, 0.12), ac ? 1.25 : 1.0);
    }
    rig.apply = () => {};
  }

  /** A small puck with an LED on top of a piece of furniture (climate or switches placed by `furniture:`). */
  private buildPuck(rig: DeviceRig, add: (g: BufferGeometry, m: Material, p?: Object3D, outline?: boolean) => Mesh, led: MeshBasicMaterial) {
    const f = this.room.furniture.find((x) => x.name === rig.cfg.furniture);
    const top = f ? furnitureTop(f) : ([0, 0, 0] as RoomPosition);
    rig.root.position.copy(this.w(top[0], top[1], top[2]));
    const body = new CylinderGeometry(0.05, 0.055, 0.03, 16);
    body.translate(0, 0.015, 0);
    add(body, lambert(0x2c2f36));
    const dot = new CylinderGeometry(0.022, 0.022, 0.008, 12);
    dot.translate(0, 0.034, 0);
    add(dot, led, rig.root, false);
    rig.anchor.copy(this.w(top[0], top[1], top[2] + 0.18));
    rig.glow = this.glow(rig.root, new Vector3(0, 0.08, 0), 0.45);
  }

  /** Fans (standing, on furniture or on the ceiling) and small on/off things (a plug, or a puck on furniture). */
  private buildSwitch(rig: DeviceRig, add: (g: BufferGeometry, m: Material, p?: Object3D, outline?: boolean) => Mesh) {
    const led = new MeshBasicMaterial({ color: 0x40444c, toneMapped: false });
    rig.led = led;
    const { height: H } = this.room.size;
    const fan = domainOf(rig.cfg.entity) === "fan";
    if (rig.cfg.look === "xmas_tree") return this.buildTree(rig, add);
    if (rig.cfg.look === "xmas_lights") return this.buildOutdoorLights(rig, add);
    if (rig.cfg.look === "xmas_window") return this.buildWindowLights(rig);
    if (!fan) {
      if (rig.cfg.furniture) return this.buildPuck(rig, add, led);
      const p = rig.cfg.position!;
      const { wall, u } = nearestWall(this.room, p);
      const f = wallFrame(this.room, wall);
      const n = dirW(f.inward);
      rig.wall = wall;
      rig.root.position.copy(this.w(...f.at(u, p[2] + 0.045, 0.04)));
      rig.root.rotation.y = Math.atan2(n.x, n.z);
      add(new BoxGeometry(0.08, 0.09, 0.07), lambert(0xf1efe9));
      const dot = new BoxGeometry(0.018, 0.018, 0.004);
      dot.translate(0.022, 0.025, 0.036);
      add(dot, led, rig.root, false);
      rig.anchor.copy(this.w(...f.at(u, p[2] + 0.2, 0.1)));
      rig.glow = this.glow(rig.root, new Vector3(0.022, 0.025, 0.06), 0.35);
      return;
    }
    const metal = lambert(0x8f8b85);
    const body = lambert(0xe6e3dc);
    const blades = new Group();
    rig.blades = blades;
    const furniture = rig.cfg.furniture ? this.room.furniture.find((x) => x.name === rig.cfg.furniture) : undefined;
    const at: RoomPosition = furniture ? furnitureTop(furniture) : rig.cfg.position!;
    const ceiling = !furniture && at[2] > H - 0.5;
    if (ceiling) {
      // rod from the ceiling, motor, four flat blades turning about the vertical
      rig.root.position.copy(this.w(at[0], at[1], Math.min(at[2], H - 0.35)));
      const rodLen = H - Math.min(at[2], H - 0.35);
      const rod = new CylinderGeometry(0.015, 0.015, rodLen, 8);
      rod.translate(0, rodLen / 2, 0);
      add(rod, metal);
      add(new CylinderGeometry(0.09, 0.08, 0.1, 16), body);
      for (let i = 0; i < 4; i++) {
        const b = new BoxGeometry(0.5, 0.01, 0.11);
        b.translate(0.33, -0.03, 0);
        const m = add(b, lambert(0x8a6a4a), blades);
        m.rotation.y = (i * Math.PI) / 2;
      }
      const l = new CylinderGeometry(0.02, 0.02, 0.01, 10);
      l.translate(0, -0.055, 0);
      add(l, led, rig.root, false);
      rig.root.add(blades);
      rig.axis = "y";
      rig.anchor.copy(this.w(at[0], at[1], Math.min(at[2], H - 0.35) - 0.25));
      rig.glow = this.glow(rig.root, new Vector3(0, -0.08, 0), 0.4);
    } else {
      // base, pole, motor and three blades facing the room's centre; half size on furniture
      const k = furniture ? 0.45 : 1;
      const hub = 1.0 * k;
      rig.root.position.copy(this.w(at[0], at[1], at[2]));
      rig.root.scale.setScalar(k);
      const toCentre = this.w(this.room.size.length / 2, this.room.size.depth / 2, 0).sub(this.w(at[0], at[1], 0));
      rig.root.rotation.y = Math.atan2(toCentre.x, toCentre.z); // local z: towards the room's centre
      add(new CylinderGeometry(0.16, 0.18, 0.03, 20).translate(0, 0.015, 0), body);
      add(new CylinderGeometry(0.016, 0.016, hub, 8).translate(0, hub / 2, 0), metal);
      const motor = new CylinderGeometry(0.075, 0.075, 0.14, 16);
      motor.rotateX(Math.PI / 2);
      motor.translate(0, hub, -0.04);
      add(motor, body);
      const cage = new CylinderGeometry(0.27, 0.27, 0.012, 24, 1, true);
      cage.rotateX(Math.PI / 2);
      cage.translate(0, hub, 0.06);
      add(cage, lambert(0xb7bbc1, { transparent: true, opacity: 0.45 }), rig.root, false);
      blades.position.set(0, hub, 0.06);
      for (let i = 0; i < 3; i++) {
        const b = new BoxGeometry(0.06, 0.22, 0.01);
        b.translate(0, 0.13, 0);
        const m = add(b, lambert(0x9fb3c8), blades);
        m.rotation.z = (i * 2 * Math.PI) / 3;
      }
      rig.root.add(blades);
      const l = new CylinderGeometry(0.018, 0.018, 0.01, 10);
      l.translate(0, hub + 0.077, -0.06);
      add(l, led, rig.root, false);
      rig.axis = "z";
      rig.anchor.copy(this.w(at[0], at[1], at[2] + (hub + 0.38) * k));
      rig.glow = this.glow(rig.root, new Vector3(0, hub + 0.09, -0.06), 0.35);
    }
    rig.apply = () => {};
  }

  /**
   * `style: xmas_tree`: a potted Christmas tree standing on the floor at `position` (or a small one on a piece of
   * furniture), with baubles, presents and a spiral of string lights that are the switch: dark glass when it is
   * off, twinkling colours and a warm halo when it is on. Still a handful of meshes: the bulbs are one InstancedMesh.
   */
  private buildTree(rig: DeviceRig, add: (g: BufferGeometry, m: Material, p?: Object3D, outline?: boolean) => Mesh) {
    const furniture = rig.cfg.furniture ? this.room.furniture.find((x) => x.name === rig.cfg.furniture) : undefined;
    const at: RoomPosition = furniture ? furnitureTop(furniture) : [rig.cfg.position![0], rig.cfg.position![1], 0];
    const scale = treeScale(rig.cfg.size, furniture ? 0.32 : 1);
    const [, k] = scale.tree; // height: where the star and the anchor sit
    rig.baseScaleXYZ = scale.tree;
    rig.root.position.copy(this.w(at[0], at[1], at[2]));
    rig.root.scale.set(...scale.tree);
    // presents facing the room's home camera
    rig.root.rotation.y = Math.atan2(this.room.camera.dirWide[0], this.room.camera.dirWide[2]);
    // pot, trunk, four tiers of branches
    add(new CylinderGeometry(0.19, 0.15, 0.24, 16).translate(0, 0.12, 0), lambert(0xa8322c));
    add(new CylinderGeometry(0.2, 0.2, 0.03, 16).translate(0, 0.235, 0), lambert(0xd9b54a));
    add(new CylinderGeometry(0.045, 0.05, 0.14, 8).translate(0, 0.3, 0), lambert(0x5a3a22));
    const green = lambert(0x1d6b3b);
    const tiers: [number, number, number][] = [
      [0.56, 0.52, 0.6],
      [0.45, 0.46, 0.88],
      [0.33, 0.4, 1.14],
      [0.2, 0.34, 1.37],
    ];
    for (const [r, h, y] of tiers) add(new ConeGeometry(r, h, 9).translate(0, y, 0), green);
    // the radius of the branches at a height (the tiers' outer edge, roughly)
    const radiusAt = (y: number) => {
      for (const [r, h, cy] of tiers) if (y >= cy - h / 2 && y <= cy + h / 2 - 0.08) return r * ((cy + h / 2 - y) / h);
      return 0.05;
    };
    // baubles: deterministic, spread round the tree
    const BAUBLES = [0xc8262f, 0xe8c25a, 0xd8dde4, 0x2f5fc0];
    const ball = new SphereGeometry(0.035, 10, 8);
    const balls: BufferGeometry[][] = BAUBLES.map(() => []);
    for (let i = 0; i < 16; i++) {
      const y = 0.42 + ((i * 0.37) % 1) * 0.95;
      const a = i * 2.39996;
      const r = radiusAt(y) + 0.01;
      balls[i % BAUBLES.length].push(ball.clone().translate(Math.cos(a) * r, y - 0.03, Math.sin(a) * r));
    }
    BAUBLES.forEach((c, i) => {
      const g = mergeGeometries(balls[i]);
      if (g) add(g, lambert(c), rig.root, false);
      balls[i].forEach((b) => b.dispose());
    });
    ball.dispose();
    // presents under the tree (Christmas mode: one more each day, opened on the 25th)
    rig.gifts = new Group();
    rig.gifts.scale.set(...scale.gifts);
    rig.root.add(rig.gifts);
    this.fillGifts(rig.gifts);
    // the star
    const star = new MeshBasicMaterial({ color: 0x8a7440, toneMapped: false });
    add(new OctahedronGeometry(0.075, 0).scale(1, 1.25, 0.45).translate(0, 1.6, 0), star, rig.root, false);
    // the string lights: a spiral from the bottom tier up to the star
    const N = 72;
    const spots: Vector3[] = [];
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1);
      const y = 0.4 + f * 1.1;
      const a = f * Math.PI * 2 * 5.5;
      const r = radiusAt(y) + 0.015;
      spots.push(new Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const bulbs = this.lamps(new SphereGeometry(0.024, 8, 6), spots.map((p) => ({ p })), (i) => BULB_COLORS[i % BULB_COLORS.length]);
    rig.root.add(bulbs.mesh);
    const starGlow = this.glow(rig.root, new Vector3(0, 1.6, 0), 0.55);
    rig.glow = this.glow(rig.root, new Vector3(0, 0.95, 0), 2.1);
    rig.tree = {
      lamps: [bulbs],
      halos: this.halos(rig.root, spots, 0.16),
      step: -1,
      extra: (on, t, twinkling) => {
        star.color.setHex(on ? 0xffe27a : 0x8a7440, SRGBColorSpace);
        const sg = starGlow.material as SpriteMaterial;
        sg.color.setRGB(1, 0.86, 0.45, SRGBColorSpace);
        sg.opacity = on ? (twinkling ? 0.55 + 0.25 * Math.sin(t * 1.3) : 0.65) : 0;
        starGlow.visible = sg.opacity > 0;
      },
    };
    this.paintTree(rig, 0, false);
    rig.anchor.copy(this.w(at[0], at[1], at[2] + 1.75 * k));
    rig.apply = () => {};
  }

  /** The first Christmas tree's star (world), where the sleigh's finale rains; undefined without a tree. */
  treeTop(): Vector3 | undefined {
    for (const rig of this.rigs.values())
      if (rig.gifts) {
        rig.root.updateWorldMatrix(true, false);
        return rig.root.localToWorld(new Vector3(0, 1.6, 0));
      }
    return undefined;
  }

  /**
   * Where the sleigh's thrown present lands beside the first Christmas tree: the floor point (world), the tree's turn
   * and its width scale (the present is sized as the pile's); undefined without a tree.
   */
  throwSpot(): { pos: [number, number, number]; yaw: number; scale: number } | undefined {
    for (const rig of this.rigs.values())
      if (rig.gifts) {
        rig.gifts.updateWorldMatrix(true, false);
        const p = rig.gifts.localToWorld(new Vector3(THROW_SPOT.x, 0, THROW_SPOT.z));
        return { pos: [p.x, p.y, p.z], yaw: rig.root.rotation.y, scale: rig.root.scale.x };
      }
    return undefined;
  }

  /** Christmas mode's presents under every tree (null: the tree's usual three). Returns whether anything changed. */
  private giftsNow: Gifts | null = null;
  setGifts(g: Gifts | null): boolean {
    const same = (this.giftsNow?.count ?? -1) === (g?.count ?? -1) && (this.giftsNow?.opened ?? false) === (g?.opened ?? false);
    if (same) return false;
    this.giftsNow = g ? { ...g } : null;
    let changed = false;
    for (const rig of this.rigs.values())
      if (rig.gifts) {
        this.fillGifts(rig.gifts);
        this.fitHit(rig);
        changed = true;
      }
    return changed;
  }

  /** (Re)builds the presents in `group`: one merged mesh per colour, so 24 presents cost a handful of draws. */
  private fillGifts(group: Group) {
    disposeTree(group);
    group.clear();
    const g = this.giftsNow;
    const spots: GiftSpot[] = g
      ? giftLayout(g.count)
      : [
          { x: 0.36, z: 0.22, y: 0, w: 0.24, h: 0.16, d: 0.2, rot: 0.4, color: 0, ribbon: 0 },
          { x: -0.32, z: 0.26, y: 0, w: 0.18, h: 0.22, d: 0.18, rot: -0.3, color: 1, ribbon: 1 },
          { x: 0.1, z: 0.42, y: 0, w: 0.16, h: 0.1, d: 0.14, rot: 0.9, color: 2, ribbon: 2 },
        ];
    group.userData.spots = spots; // for its tap target
    const byColor = new Map<number, BufferGeometry[]>();
    const put = (color: number, b: GiftBox) => {
      const geo = new BoxGeometry(...b.size).rotateY(b.rot).translate(...b.pos);
      const list = byColor.get(color) ?? [];
      list.push(geo);
      byColor.set(color, list);
    };
    for (const s of spots)
      for (const b of giftBoxes(s, !!g?.opened)) {
        const paper = GIFT_COLORS[s.color];
        const color = b.kind === "paper" ? paper : b.kind === "lid" ? paper : b.kind === "tissue" ? 0xf4f1ea : RIBBON_COLORS[s.ribbon];
        put(color, b);
      }
    for (const [color, geos] of byColor) {
      const merged = mergeGeometries(geos);
      geos.forEach((x) => x.dispose());
      if (!merged) continue;
      const m = new Mesh(merged, lambert(color));
      m.raycast = () => {};
      group.add(m);
    }
  }

  /** InstancedMesh lamps at spots (each optionally turned by a quaternion), coloured per index. */
  private lamps(geo: BufferGeometry, spots: { p: Vector3; q?: Object3D["quaternion"] }[], color: (i: number) => number, phaseOf = (i: number) => (i * 0.618034) % 1): Lamps {
    const mesh = new InstancedMesh(geo, new MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: DoubleSide }), spots.length);
    mesh.raycast = () => {};
    const m = new Object3D();
    const colors: Color[] = [];
    const phase: number[] = [];
    spots.forEach(({ p, q }, i) => {
      m.position.copy(p);
      if (q) m.quaternion.copy(q);
      else m.quaternion.identity();
      m.updateMatrix();
      mesh.setMatrixAt(i, m.matrix);
      colors.push(new Color().setHex(color(i), SRGBColorSpace));
      phase.push(phaseOf(i));
    });
    return { mesh, colors, phase };
  }

  /** One additive glow per lamp (a single Points draw), coloured by paintTree. */
  private halos(parent: Object3D, spots: Vector3[], size: number): Points {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(spots.flatMap((p) => [p.x, p.y, p.z])), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(spots.length * 3), 3));
    const pts = new Points(g, new PointsMaterial({ size, map: this.glowTex, vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
    pts.raycast = () => {};
    pts.visible = false;
    parent.add(pts);
    return pts;
  }

  /** The string lights for a time: off (dark glass), on and still, or on and twinkling. */
  private paintTree(rig: DeviceRig, now: number, twinkling: boolean) {
    const tree = rig.tree!;
    const on = !!rig.visual && rig.visual.amount > 0.5 && rig.visual.available;
    const t = now / 1000;
    const c = new Color();
    const halo = tree.halos.geometry.getAttribute("color") as BufferAttribute;
    let h = 0;
    for (const l of tree.lamps) {
      const own = l.halo?.geometry.getAttribute("color") as BufferAttribute | undefined;
      const boost = on && l.wave ? this.deerGlow : 0;
      l.colors.forEach((base, i) => {
        let b = !on ? 0.09 : twinkling ? bulbLevel(this.pulse, t, l.phase[i], this.pulseEnergy) : 0.9;
        // greeting the sleigh: a fast, strong flicker over the twinkle
        if (boost > 0) b *= 1 + boost * (0.6 + 0.6 * Math.sin(now / 45 + l.phase[i] * 6.283));
        l.mesh.setColorAt(i, c.copy(base).multiplyScalar(b));
        if (own) own.setXYZ(i, c.r * 0.8, c.g * 0.8, c.b * 0.8);
        else halo.setXYZ(h++, c.r * 0.8, c.g * 0.8, c.b * 0.8);
      });
      if (l.mesh.instanceColor) l.mesh.instanceColor.needsUpdate = true;
      if (own) {
        own.needsUpdate = true;
        l.halo!.visible = on;
      }
    }
    halo.needsUpdate = true;
    tree.halos.visible = on;
    tree.extra?.(on, this.pulse === "fast" ? t * FAST_SPEED : t, twinkling);
  }

  /**
   * The roof reindeer at a fraction `k` of the sleigh's flight (undefined: no flight, or a still one): it rears up
   * and waves at the close pass, then settles back. Returns true when it moved (a frame to draw).
   */
  reindeerWave(k: number | undefined, now: number): boolean {
    const d = this.deer;
    if (!d || !this.rigs.has(d.rig.cfg.entity) || this.rigs.get(d.rig.cfg.entity) !== d.rig) return false;
    const p = reindeerPose(k ?? Number.NaN);
    const resting = p.glow === 0;
    if (resting && !this.deerPosed) return false;
    this.deerPosed = !resting;
    d.rear.rotation.z = p.rear;
    d.leg.rotation.z = p.leg;
    d.head.rotation.z = -p.head;
    this.deerGlow = p.glow;
    this.paintTree(d.rig, now, this.twinkles(d.rig));
    return true;
  }

  /** Christmas lights on the music (see pulse.ts): the mode and the latest beat energy (0..1). */
  private pulse: PulseMode = "off";
  private pulseEnergy = 0.5;

  /** Sets the pulse mode; returns true when the lights have to be redrawn now. */
  setPulse(mode: PulseMode): boolean {
    if (mode === this.pulse) return false;
    this.pulse = mode;
    for (const r of this.rigs.values()) if (r.tree) r.tree.step = -1;
    return true;
  }

  /** The beat's energy for the "live" pulse (read on the next pulse step). */
  setPulseEnergy(e: number) {
    this.pulseEnergy = e;
  }

  get pulsing(): PulseMode {
    return this.pulse;
  }

  /**
   * `style: xmas_lights`: Christmas lights outside the house. A multicolour string hangs from the eaves of each
   * wall in `walls` (outside, sagging between hooks), a curtain of strands ending in stars hangs on the `stars`
   * wall (seen through its windows from inside), and a white wire reindeer outlined in yellow bulbs stands on the
   * roof line at `reindeer`. Built in world space (the root stays at the origin); the tap box is the reindeer,
   * else the first wall's eave.
   */
  private buildOutdoorLights(rig: DeviceRig, add: (g: BufferGeometry, m: Material, p?: Object3D, outline?: boolean) => Mesh) {
    const { height: H } = this.room.size;
    const cfg = rig.cfg;
    const wallLen = (w: WallName) => (w === "north" || w === "south" ? this.room.size.length : this.room.size.depth);
    const lamps: Lamps[] = [];
    const glowAt: Vector3[] = [];
    const extras: ((on: boolean, t: number) => void)[] = [];
    // the string along the eaves
    const eave: Vector3[] = [];
    for (const wall of cfg.walls ?? []) {
      const f = wallFrame(this.room, wall);
      for (const [u, dv] of stringBulbs(wallLen(wall))) eave.push(this.w(...f.at(u, H - 0.03 - dv, -0.07)));
    }
    if (eave.length) {
      lamps.push(this.lamps(new SphereGeometry(0.026, 8, 6), eave.map((p) => ({ p })), (i) => STRING_COLORS[i % STRING_COLORS.length]));
      glowAt.push(...eave);
    }
    // the curtain of stars
    if (cfg.stars) {
      const f = wallFrame(this.room, cfg.stars);
      const L = wallLen(cfg.stars);
      const out = dirW(f.inward).multiplyScalar(-1);
      const q = new Object3D();
      q.rotation.y = Math.atan2(out.x, out.z);
      const small: Vector3[] = [];
      const stars: Vector3[] = [];
      const n = Math.max(2, Math.floor((L - 0.3) / 0.28));
      for (let i = 0; i <= n; i++) {
        const u = 0.15 + (i / n) * (L - 0.3);
        const drop = [0.32, 0.55, 0.42, 0.7][i % 4];
        for (let j = 1; j <= 3; j++) small.push(this.w(...f.at(u, H - 0.06 - (drop * j) / 4, -0.06)));
        stars.push(this.w(...f.at(u, H - 0.06 - drop - 0.05, -0.06)));
      }
      lamps.push(this.lamps(new SphereGeometry(0.016, 6, 5), small.map((p) => ({ p })), (i) => STRING_COLORS[(i + 2) % STRING_COLORS.length]));
      lamps.push(this.lamps(starGeometry(0.07), stars.map((p) => ({ p, q: q.quaternion })), (i) => STAR_COLORS[i % STAR_COLORS.length], (i) => (i * 0.381966) % 1));
      glowAt.push(...small, ...stars);
    }
    // the reindeer on the roof
    let hitBox: Box3 | undefined;
    if (cfg.reindeer) {
      const [x, y] = cfg.reindeer;
      const { wall } = nearestWall(this.room, [x, y, 0]);
      const along = dirW(wallFrame(this.room, wall).along);
      const g = new Group();
      g.position.copy(this.w(x, y, H));
      g.rotation.y = Math.atan2(-along.z, along.x);
      rig.root.add(g);
      // rear (on the hind hooves) → body → the near front leg and the head, each on its own pivot
      const parts = reindeerParts();
      const rear = new Group();
      rear.position.copy(parts.hind);
      g.add(rear);
      const body = new Group();
      body.position.copy(parts.hind).multiplyScalar(-1);
      rear.add(body);
      const leg = new Group();
      leg.position.copy(parts.leg.pivot);
      const head = new Group();
      head.position.copy(parts.head.pivot);
      body.add(leg, head);
      const white = new MeshBasicMaterial({ color: 0x9a9ca4, toneMapped: false });
      const mesh = add(parts.body.frame, white, body);
      add(parts.leg.frame, white, leg);
      add(parts.head.frame, white, head);
      for (const [part, parent] of [[parts.body, body], [parts.leg, leg], [parts.head, head]] as const) {
        const l = this.lamps(new SphereGeometry(0.02, 6, 5), part.bulbs.map((p) => ({ p })), () => 0xffcf4a);
        l.wave = true;
        l.halo = this.halos(parent, part.bulbs, 0.17);
        parent.add(l.mesh);
        lamps.push(l);
      }
      this.deer = { rig, rear, leg, head };
      g.updateMatrixWorld(true);
      extras.push((on) => white.color.setHex(on ? 0xf6f8ff : 0x9a9ca4, SRGBColorSpace));
      hitBox = new Box3().setFromObject(mesh).expandByScalar(0.08);
      rig.anchor.copy(this.w(x, y, H + 1.3));
    }
    for (const l of lamps) if (!l.mesh.parent) rig.root.add(l.mesh);
    rig.tree = {
      lamps,
      halos: this.halos(rig.root, glowAt, 0.17),
      step: -1,
      extra: (on, t) => extras.forEach((e) => e(on, t)),
    };
    if (!hitBox) {
      // no reindeer: the first wall's eave, a strip outside its top
      const w0 = (cfg.walls ?? ["north"])[0];
      const f = wallFrame(this.room, w0);
      const mid = this.w(...f.at(wallLen(w0) / 2, H - 0.05, -0.07));
      rig.anchor.copy(this.w(...f.at(wallLen(w0) / 2, H + 0.3, -0.07)));
      const a = dirW(f.along);
      const L = wallLen(w0);
      hitBox = new Box3().setFromCenterAndSize(mid, new Vector3(Math.abs(a.x) > 0.5 ? L : 0.3, 0.3, Math.abs(a.z) > 0.5 ? L : 0.3));
    }
    hitBox.getCenter(rig.hit.position);
    hitBox.getSize(rig.hit.scale);
    rig.fixedHit = true;
    this.paintTree(rig, 0, false);
    rig.apply = () => {};
  }

  /**
   * `style: xmas_window`: a warm white icicle string inside, along the curtain rod over a window: from a little
   * before the window to a little past it, just under the ceiling, with short strands dangling. Same lamps, halos
   * and twinkle as the other Christmas lights; built in world space, the tap box is the strip along the rod.
   */
  private buildWindowLights(rig: DeviceRig) {
    const { height: H } = this.room.size;
    const ref = rig.cfg.window!;
    const o = openingOf(this.room, ref)!;
    const f = wallFrame(this.room, ref.wall);
    const wallLen = ref.wall === "north" || ref.wall === "south" ? this.room.size.length : this.room.size.depth;
    const u0 = Math.max(0.03, o.u0 - 0.12);
    const u1 = Math.min(wallLen - 0.03, o.u1 + 0.12);
    const rod = Math.min(H - 0.06, o.v1 + 0.14);
    const inset = 0.1;
    const spots = icicleBulbs(u1 - u0).map(([u, dv]) => this.w(...f.at(u0 + u, rod - dv, inset)));
    const lamps = [this.lamps(new SphereGeometry(0.014, 6, 5), spots.map((p) => ({ p })), () => WARM_WHITE)];
    rig.root.add(lamps[0].mesh);
    rig.tree = { lamps, halos: this.halos(rig.root, spots, 0.12), step: -1 };
    const mid = (u0 + u1) / 2;
    rig.anchor.copy(this.w(...f.at(mid, rod + 0.05, inset + 0.2)));
    const a = dirW(f.along);
    const L = u1 - u0;
    const hitBox = new Box3().setFromCenterAndSize(this.w(...f.at(mid, rod - 0.1, inset)), new Vector3(Math.abs(a.x) > 0.5 ? L : 0.25, 0.32, Math.abs(a.z) > 0.5 ? L : 0.25));
    hitBox.getCenter(rig.hit.position);
    hitBox.getSize(rig.hit.scale);
    rig.fixedHit = true;
    this.paintTree(rig, 0, false);
    rig.apply = () => {};
  }

  /** A tree whose lights are on and may move (not in Modo ahorro nor with reduced motion): it keeps twinkling. */
  private twinkles(r: DeviceRig): boolean {
    return !!r.tree && this.spinMotion && !!r.visual && r.visual.amount > 0.5 && r.visual.available;
  }

  /** A soft additive halo (the device's "light"): hidden until its state turns it on. */
  private glow(parent: Object3D, at: Vector3, size: number): Sprite {
    const s = new Sprite(new SpriteMaterial({ map: this.glowTex, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
    s.position.copy(at);
    s.scale.setScalar(size);
    s.visible = false;
    s.raycast = () => {};
    parent.add(s);
    return s;
  }

  // ---------- state ----------

  /**
   * Shows a device's state. `animate`: a cover or a door moves there (MOVE_MS) and a fan spins a burst; else
   * (first sight, reduced motion) it snaps. Returns true when something has to be drawn.
   */
  update(entity: string, v: DeviceVisual, animate: boolean): boolean {
    const rig = this.rigs.get(entity);
    if (!rig) return false;
    const prev = rig.visual;
    rig.visual = v;
    const now = performance.now();
    if (rig.cfg.kind === "cover" || rig.cfg.kind === "opening") {
      if (animate && this.moveMotion && Math.abs(v.amount - rig.shown) > 0.001) rig.move = { from: rig.shown, to: v.amount, start: now };
      else {
        rig.move = undefined;
        rig.shown = v.amount;
        rig.apply(v.amount);
        this.fitHit(rig);
      }
    }
    const on = v.amount > 0.5 && v.available;
    if (rig.tree) {
      this.paintTree(rig, now, this.twinkles(rig));
      rig.tree.step = -1;
    }
    if (rig.led) {
      const rgb = rig.cfg.kind === "climate" ? CLIMATE_COLORS[v.look ?? "off"] : on ? ([125, 255, 176] as const) : CLIMATE_COLORS.off;
      const dim = rig.cfg.kind === "climate" && on && !v.active ? 0.55 : 1;
      rig.led.color.setRGB((rgb[0] / 255) * dim, (rgb[1] / 255) * dim, (rgb[2] / 255) * dim, SRGBColorSpace);
    }
    if (rig.glow) {
      const mat = rig.glow.material as SpriteMaterial;
      const rgb = rig.cfg.kind === "climate" ? CLIMATE_COLORS[v.look ?? "off"] : rig.tree ? ([255, 196, 120] as const) : ([125, 255, 176] as const);
      mat.color.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, SRGBColorSpace);
      mat.opacity = !on ? 0 : rig.cfg.kind === "climate" ? (v.active ? 0.55 : 0.18) : rig.tree ? 0.42 : 0.5;
      rig.glow.visible = mat.opacity > 0;
    }
    if (rig.blades && prev && (prev.amount > 0.5) !== on && animate && this.spinMotion) {
      rig.spin = { on, start: now };
      rig.spinLast = now;
    }
    return true;
  }

  /** The fan whose panel is open spins while it is on (and motion is allowed); others only for their burst. */
  setSpinning(entity: string | undefined): boolean {
    if (this.spinning === entity) return false;
    this.spinning = entity;
    const rig = entity ? this.rigs.get(entity) : undefined;
    return !!rig?.blades;
  }

  /** Motion allowed: `spin` (not in Modo ahorro nor with reduced motion), `move` (not with reduced motion). */
  setMotion(spin: boolean, move: boolean) {
    this.spinMotion = spin;
    this.moveMotion = move;
    if (!spin) for (const r of this.rigs.values()) r.spin = undefined;
    // the trees' lights: still (bright) without motion, twinkling again with it
    for (const r of this.rigs.values()) if (r.tree) this.paintTree(r, performance.now(), this.twinkles(r));
    if (!move)
      for (const r of this.rigs.values())
        if (r.move) {
          r.shown = r.move.to;
          r.apply(r.shown);
          r.move = undefined;
          this.fitHit(r);
        }
  }

  bounce(entity: string): boolean {
    const rig = this.rigs.get(entity);
    if (!rig || rig.cfg.kind === "cover" || rig.cfg.kind === "opening" || rig.cfg.look === "xmas_lights" || rig.cfg.look === "xmas_window") return false;
    rig.bounce = performance.now();
    return true;
  }

  /** Advances moves, spins and bounces (~30 fps). `keep`: something is still running. */
  tick(now: number): { draw: boolean; keep: boolean } {
    let running = false;
    let trees = false;
    for (const r of this.rigs.values()) {
      if (r.move || r.spin || r.bounce !== undefined || this.spinsNow(r)) running = true;
      if (this.twinkles(r)) trees = true;
    }
    if (!running && !trees) return { draw: false, keep: false };
    // twinkling trees alone: a redraw only when their step changes (~8 a second; 20 while pulsing), not at 30 fps
    let treeDrawn = false;
    if (trees) {
      const step = Math.floor(now / stepMs(this.pulse));
      for (const r of this.rigs.values())
        if (this.twinkles(r) && r.tree!.step !== step) {
          r.tree!.step = step;
          this.paintTree(r, now, true);
          treeDrawn = true;
        }
    }
    if (!running) return { draw: treeDrawn, keep: true };
    if (now - this.last < 33) return { draw: treeDrawn, keep: true };
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    let keep = trees;
    for (const r of this.rigs.values()) {
      if (r.move) {
        const k = (now - r.move.start) / MOVE_MS;
        r.shown = r.move.from + (r.move.to - r.move.from) * easeInOut(k);
        r.apply(r.shown);
        if (k >= 1) {
          r.move = undefined;
          this.fitHit(r);
        }
        else keep = true;
      }
      if (r.blades) {
        let speed = 0;
        if (this.spinsNow(r)) speed = 2.2;
        else if (r.spin) {
          const t = now - r.spin.start;
          speed = fanSpeed(r.spin.on, t);
          if (t >= (r.spin.on ? FAN_SPIN_MS : FAN_STOP_MS)) r.spin = undefined;
        }
        if (speed > 0) {
          r.blades.rotation[r.axis ?? "z"] += speed * 2 * Math.PI * dt;
          keep = true;
        }
        if (r.spin || this.spinsNow(r)) keep = true;
      }
      if (r.bounce !== undefined) {
        const k = (now - r.bounce) / BOUNCE_MS;
        const base = r.baseScale ?? (r.cfg.kind === "switch" && r.cfg.furniture && domainOf(r.cfg.entity) === "fan" ? 0.45 : 1);
        const b = k >= 1 ? 1 : bounceScale(k);
        if (r.baseScaleXYZ) r.root.scale.set(...r.baseScaleXYZ).multiplyScalar(b);
        else r.root.scale.setScalar(base * b);
        if (k >= 1) r.bounce = undefined;
        else keep = true;
      }
    }
    return { draw: true, keep };
  }

  private spinsNow(r: DeviceRig): boolean {
    return !!r.blades && this.spinMotion && this.spinning === r.cfg.entity && !!r.visual && r.visual.amount > 0.5 && r.visual.available;
  }

  // ---------- the scene's queries ----------

  /** Tap targets; not on a wall the camera cuts away (a tap there means what is seen through it; marker and menu still reach it). */
  /**
   * The windows tapped for their own panel (by selection id; a window with a contact sensor has the sensor's, so
   * its leaf and its glass open the same panel): a thin invisible box over each one's glass. A device on the same window (a blind, a
   * curtain) stands in front of it and wins the tap where it covers the glass.
   */
  setWindows(list: readonly { id: string; wall: WallName; index: number }[]) {
    this.clearWindows();
    for (const { id, wall, index } of list) {
      const o = this.room.walls[wall]?.[index];
      if (!o) continue;
      const f = wallFrame(this.room, wall);
      const hit = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ visible: false }));
      hit.userData.entity = id;
      const um = (o.u0 + o.u1) / 2;
      const vm = (o.v0 + o.v1) / 2;
      hit.position.copy(this.w(...f.at(um, vm, 0.06)));
      const along = dirW(f.along);
      const w = o.u1 - o.u0;
      const h = o.v1 - o.v0;
      // world axes: along x (north/south walls) or z (east/west walls); y up; 0.16 m deep
      hit.scale.set(Math.abs(along.x) > 0.5 ? w : 0.16, h, Math.abs(along.z) > 0.5 ? w : 0.16);
      this.group.add(hit);
      const anchor = this.w(...f.at(um, vm, 0.12));
      const inward = dirW(f.inward);
      // no outline when selected: a hull around translucent glass reads as a solid slab
      const win: WindowHit = { wall, hit, anchor, pos: hit.position.clone(), scale: hit.scale.clone(), inward };
      this.windows.set(id, win);
      this.layoutWindowHit(win);
    }
  }

  /** view_mode: top: window tap boxes reach further into the room (seen from above, the glass is a thin line). */
  setTopView(on: boolean) {
    if (on === this.top) return;
    this.top = on;
    for (const w of this.windows.values()) this.layoutWindowHit(w);
  }

  private layoutWindowHit(w: WindowHit) {
    const depth = this.top ? WINDOW_HIT_DEPTH_TOP : WINDOW_HIT_DEPTH;
    const n = w.inward;
    w.hit.scale.set(Math.abs(n.x) > 0.5 ? depth : w.scale.x, w.scale.y, Math.abs(n.z) > 0.5 ? depth : w.scale.z);
    w.hit.position.copy(w.pos).addScaledVector(n, (depth - WINDOW_HIT_DEPTH) / 2);
  }

  private clearWindows() {
    for (const w of this.windows.values()) {
      w.hit.removeFromParent();
      w.hit.geometry.dispose();
      (w.hit.material as Material).dispose();
    }
    this.windows.clear();
  }

  private onShownWall = (wall?: WallName) => !wall || (this.wallFades.get(wall) ?? 1) >= 0.5;

  /** The devices as drawn (same ones as `hits`), for a tap on something in front of a resident. */
  drawn(): DrawnThing[] {
    return [...this.rigs.values()].filter((r) => this.onShownWall(r.wall)).map((r) => ({ entity: r.cfg.entity, meshes: drawnMeshes(r.root) }));
  }

  /** Tap targets: the devices and windows on walls that are not cut away. */
  hits(): Mesh[] {
    const shown = this.onShownWall;
    return [...this.rigs.values()]
      .filter((r) => shown(r.wall))
      .map((r) => r.hit)
      .concat([...this.windows.values()].filter((w) => shown(w.wall)).map((w) => w.hit));
  }

  /**
   * Windows on cut-away walls: tapped only when nothing else is under the pointer (what is seen through the wall
   * wins), so the window nearest the camera still opens its panel.
   */
  fallbackHits(): Mesh[] {
    return [...this.windows.values()].filter((w) => (this.wallFades.get(w.wall) ?? 1) < 0.5).map((w) => w.hit);
  }

  anchors(): [string, Vector3][] {
    return [...this.rigs.values()].map((r): [string, Vector3] => [r.cfg.entity, r.anchor]).concat([...this.windows].map(([id, w]): [string, Vector3] => [id, w.anchor]));
  }

  parts(entity: string): Mesh[] | undefined {
    return this.rigs.get(entity)?.parts;
  }

  /** The wall cutaway: devices on that wall fade with it, down to GHOST_FADE. */
  wallFade(wall: WallName, fade: number) {
    this.wallFades.set(wall, fade);
    for (const r of this.rigs.values()) if (r.wall === wall) this.applyFade(r);
  }

  private applyFade(r: DeviceRig) {
    if (!r.wall) return;
    const f = Math.max(GHOST_FADE, this.wallFades.get(r.wall) ?? 1);
    for (const { m, base } of r.mats) {
      m.opacity = base * f;
      m.transparent = m.opacity < 0.999;
      m.depthWrite = f > 0.5;
    }
  }

  private clear() {
    this.glass.length = 0;
    for (const r of this.rigs.values()) {
      for (const o of r.hidden) o.visible = true;
      r.hit.removeFromParent();
      r.hit.geometry.dispose();
      (r.hit.material as Material).dispose();
      r.root.removeFromParent();
      disposeTree(r.root);
    }
    this.rigs.clear();
  }

  dispose() {
    this.clear();
    this.clearWindows();
    this.group.removeFromParent();
  }
}

function disposeTree(root: Object3D) {
  const mats = new Set<Material>();
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = (o as Mesh | Sprite).material as Material | Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => mats.add(x));
    else if (mat) mats.add(mat);
  });
  mats.forEach((m) => m.dispose());
}

/** A flat five-pointed star of outer radius r, in the xy plane facing +z. */
function starGeometry(r: number): BufferGeometry {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    if (i) s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  s.closePath();
  return new ShapeGeometry(s);
}

type DeerPart = "body" | "leg" | "head";

/**
 * A wire reindeer (local metres: x forward, y up, standing on y = 0, ~1.2 m to the antler tips), in three parts that
 * move on their own (greeting the sleigh): the body with the hind and far legs, the near front leg (local to its
 * shoulder, `pivot`) and the neck, head and antlers (local to the neck's base). Each part's frame is thin rods merged
 * into one geometry, with where its outline bulbs go (one side, every ~7 cm along the rods). `hind`: the hind hooves,
 * where it rears up.
 */
export function reindeerParts(): { hind: Vector3 } & Record<DeerPart, { frame: BufferGeometry; bulbs: Vector3[]; pivot: Vector3 }> {
  type P = [number, number];
  // [from, to, part]: a front leg on the near side waves, so only that side's copy of it is the "leg" part
  const side: [P, P, DeerPart][] = [
    // body
    [[-0.32, 0.56], [0.24, 0.6], "body"],
    [[-0.3, 0.38], [0.22, 0.4], "body"],
    [[-0.32, 0.56], [-0.3, 0.38], "body"],
    [[0.24, 0.6], [0.22, 0.4], "body"],
    // legs
    [[0.18, 0.4], [0.22, 0.0], "body"],
    [[0.24, 0.42], [0.3, 0.02], "leg"],
    [[-0.24, 0.38], [-0.27, 0.0], "body"],
    [[-0.3, 0.4], [-0.36, 0.03], "body"],
    // neck and head
    [[0.2, 0.6], [0.34, 0.86], "head"],
    [[0.26, 0.5], [0.4, 0.82], "head"],
    [[0.34, 0.86], [0.52, 0.8], "head"],
    [[0.52, 0.8], [0.5, 0.73], "head"],
    [[0.5, 0.73], [0.4, 0.78], "head"],
    // antlers
    [[0.35, 0.87], [0.28, 1.08], "head"],
    [[0.28, 1.08], [0.2, 1.17], "head"],
    [[0.28, 1.08], [0.36, 1.2], "head"],
    [[0.31, 0.98], [0.42, 1.04], "head"],
    // tail
    [[-0.32, 0.56], [-0.4, 0.62], "body"],
  ];
  const pivot: Record<DeerPart, Vector3> = { body: new Vector3(), leg: new Vector3(0.24, 0.42, 0), head: new Vector3(0.23, 0.55, 0) };
  const rods: Record<DeerPart, BufferGeometry[]> = { body: [], leg: [], head: [] };
  const bulbs: Record<DeerPart, Vector3[]> = { body: [], leg: [], head: [] };
  const up = new Vector3(0, 1, 0);
  const rod = (part: DeerPart, a0: Vector3, b0: Vector3) => {
    const a = a0.clone().sub(pivot[part]);
    const b = b0.clone().sub(pivot[part]);
    const g = new CylinderGeometry(0.009, 0.009, a.distanceTo(b), 5);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
    rods[part].push(g);
  };
  const W = 0.07;
  for (const z of [-W, W])
    for (const [[x1, y1], [x2, y2], tag] of side) {
      const part: DeerPart = tag === "leg" && z < 0 ? "body" : tag;
      const a = new Vector3(x1, y1, z);
      const b = new Vector3(x2, y2, z);
      rod(part, a, b);
      if (z > 0) {
        const n = Math.max(1, Math.round(a.distanceTo(b) / 0.07));
        for (let i = 0; i < n; i++) bulbs[part].push(a.clone().lerp(b, (i + 0.5) / n).add(new Vector3(0, 0, 0.012)).sub(pivot[part]));
      }
    }
  // cross rods between the two sides (back, shoulders, hips, head)
  for (const [x, y, part] of [[-0.32, 0.56, "body"], [0.24, 0.6, "body"], [-0.3, 0.38, "body"], [0.22, 0.4, "body"], [0.34, 0.86, "head"], [0.52, 0.8, "head"]] as [number, number, DeerPart][])
    rod(part, new Vector3(x, y, -W), new Vector3(x, y, W));
  const out = (part: DeerPart) => {
    const frame = mergeGeometries(rods[part])!;
    rods[part].forEach((g) => g.dispose());
    return { frame, bulbs: bulbs[part], pivot: pivot[part] };
  };
  return { hind: new Vector3(-0.33, 0, 0), body: out("body"), leg: out("leg"), head: out("head") };
}
