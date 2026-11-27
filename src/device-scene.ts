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
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Texture,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CLIMATE_COLORS, domainOf, easeInOut, FAN_SPIN_MS, FAN_STOP_MS, fanSpeed, furnitureTop, leafTravel, MOVE_MS, openingOf, slideLeaves, type DeviceConfig, type DeviceVisual } from "./devices";
import type { Opening, RoomSpec, WallName } from "./room";
import type { RoomPosition } from "./types";
import { bounceScale, BOUNCE_MS } from "./feedback";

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
}

/** Lambert, flat; a faint emissive of its own colour so a white unit still reads as white in a dark room */
const lambert = (color: number, o: { transparent?: boolean; opacity?: number; glass?: boolean } = {}) => {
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

export class DeviceLayer {
  private rigs = new Map<string, DeviceRig>();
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
  /** the fan whose panel is open: it spins while it is on (motion allowed) */
  private spinning?: string;

  constructor(
    scene: Object3D,
    private readonly room: RoomSpec,
    private readonly w: WorldOf,
    private readonly glowTex: Texture,
    /** fills and decorative curtains of each opening, by `${wall}:${index}` (the scene keeps them) */
    private readonly fills: Map<string, { fill: Mesh; curtains: Mesh[] }>,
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
    rig.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(rig.root);
    const size = box.getSize(new Vector3()).addScalar(0.1);
    rig.hit.scale.set(Math.max(size.x, 0.3), Math.max(size.y, 0.3), Math.max(size.z, 0.3));
    box.getCenter(rig.hit.position);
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
      add(g, lambert(0x9c7a55));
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
      add(pane, lambert(0x2c3e58, { transparent: true, opacity: 0.55, glass: true }), rig.root, false);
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
    const glass = lambert(0x2c3e58, { transparent: true, opacity: 0.55, glass: true });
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
    if (rig.led) {
      const rgb = rig.cfg.kind === "climate" ? CLIMATE_COLORS[v.look ?? "off"] : on ? ([125, 255, 176] as const) : CLIMATE_COLORS.off;
      const dim = rig.cfg.kind === "climate" && on && !v.active ? 0.55 : 1;
      rig.led.color.setRGB((rgb[0] / 255) * dim, (rgb[1] / 255) * dim, (rgb[2] / 255) * dim, SRGBColorSpace);
    }
    if (rig.glow) {
      const mat = rig.glow.material as SpriteMaterial;
      const rgb = rig.cfg.kind === "climate" ? CLIMATE_COLORS[v.look ?? "off"] : ([125, 255, 176] as const);
      mat.color.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, SRGBColorSpace);
      mat.opacity = !on ? 0 : rig.cfg.kind === "climate" ? (v.active ? 0.55 : 0.18) : 0.5;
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
    if (!rig || rig.cfg.kind === "cover" || rig.cfg.kind === "opening") return false;
    rig.bounce = performance.now();
    return true;
  }

  /** Advances moves, spins and bounces (~30 fps). `keep`: something is still running. */
  tick(now: number): { draw: boolean; keep: boolean } {
    let running = false;
    for (const r of this.rigs.values()) if (r.move || r.spin || r.bounce !== undefined || this.spinsNow(r)) running = true;
    if (!running) return { draw: false, keep: false };
    if (now - this.last < 33) return { draw: false, keep: true };
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    let keep = false;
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
        const base = r.cfg.kind === "switch" && r.cfg.furniture && domainOf(r.cfg.entity) === "fan" ? 0.45 : 1;
        r.root.scale.setScalar(base * (k >= 1 ? 1 : bounceScale(k)));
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

  /** Tap targets: the devices and windows on walls that are not cut away. */
  hits(): Mesh[] {
    const shown = (wall?: WallName) => !wall || (this.wallFades.get(wall) ?? 1) >= 0.5;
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

