/**
 * Three.js side of "Modo vivo" events (display only). Each event is built when it starts and fully
 * disposed when it ends. Board games use generic pieces (no artwork or logos), in three looks (hex tiles,
 * square tiles with a tablet, a scenario book with standees); the pets are low-poly, in three looks (a
 * long-haired cat with a bow tie, a small terrier, a tiny big-eared puppy), with a simple walk cycle (leg
 * swing, tail wag) and a sit pose. Which games and pets exist comes from the `live:` config.
 */
import { leapPose, leapRoot, type LeapAt } from "./leap";
import { AdditiveBlending, Group, Object3D, Sprite, SpriteMaterial, Vector3, type Texture } from "three";
import type { RoomSpec } from "./room";
import { petPose, type GameModel, type LiveEvent, type PetModel } from "./live-mode";
import type { Part } from "./printer";
import { buildParts } from "./printer-scene";

export interface LiveEffect {
  object: Object3D;
  /** per frame (t: ms since start); only animated events have it */
  update?: (t: number) => void;
  dispose(): void;
}

/** room (x east, y south, z up) -> world [x, y up, z] */
type World = (x: number, y: number, z: number) => [number, number, number];
const worldFor =
  (room: RoomSpec): World =>
  (x, y, z) => [x - room.size.length / 2, z, y - room.size.depth / 2];

const box = (size: Part["size"], pos: Part["pos"], color: number, rot?: Part["rot"], glow?: boolean): Part => ({ shape: "box", size, pos, color, ...(rot ? { rot } : {}), ...(glow ? { glow } : {}) });
const cyl = (r: number, h: number, pos: Part["pos"], color: number, rot?: Part["rot"], r2 = r): Part => ({ shape: "cyl", size: [r, h, r2], pos, color, ...(rot ? { rot } : {}) });
const sph = (size: Part["size"], pos: Part["pos"], color: number, rot?: Part["rot"]): Part => ({ shape: "sphere", size, pos, color, ...(rot ? { rot } : {}) });
const cone = (r: number, h: number, pos: Part["pos"], color: number, rot?: Part["rot"]): Part => ({ shape: "cone", size: [r, h, r], pos, color, ...(rot ? { rot } : {}) });

function staticModel(parts: Part[], at: [number, number, number], rotY = 0): LiveEffect {
  const m = buildParts(parts);
  m.group.position.set(...at);
  m.group.rotation.y = rotY;
  return { object: m.group, dispose: () => m.dispose() };
}

// ---------- board games on the dining table (local: x across, z along the table) ----------

function hexGame(at: [number, number, number]): LiveEffect {
  const TERRAIN = [0xe0c050, 0x2e6b33, 0x8cc860, 0xb5552c, 0x8a8f96];
  const r = 0.06;
  const parts: Part[] = [];
  let n = 0;
  for (let q = -2; q <= 2; q++)
    for (let s = -2; s <= 2; s++) {
      if (Math.abs(q + s) > 2) continue;
      const x = r * Math.sqrt(3) * (q + s / 2);
      const z = r * 1.5 * s;
      const desert = q === 0 && s === 0;
      parts.push(cyl(r * 0.97, 0.008, [x, 0.004, z], desert ? 0xd8c49a : TERRAIN[(n * 7 + q * 3 + s) % 5], [0, Math.PI / 6, 0]));
      parts.push(desert ? cyl(0.008, 0.035, [x, 0.026, z], 0x3a3a3e) : cyl(0.014, 0.003, [x, 0.0095, z], 0xf1e7cf));
      n++;
    }
  const players = [0xc0302a, 0x2f5fc0, 0xf2f2f2, 0xe08a20];
  players.forEach((c, i) => {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const [x, z] = [Math.cos(a) * r * 2.1, Math.sin(a) * r * 2.1];
    parts.push(box([0.016, 0.012, 0.016], [x, 0.014, z], c), cone(0.013, 0.01, [x, 0.025, z], c, [0, Math.PI / 4, 0]));
    parts.push(box([0.05, 0.006, 0.008], [x * 0.8, 0.011, z * 0.8], c, [0, a, 0]));
  });
  parts.push(box([0.016, 0.016, 0.016], [0.22, 0.008, 0.28], 0xf4f1ea, [0, 0.4, 0]), box([0.016, 0.016, 0.016], [0.25, 0.008, 0.31], 0xf4f1ea, [0, 1.1, 0]));
  return staticModel(parts, at);
}

function tilesGame(at: [number, number, number]): LiveEffect & { tablet?: () => void } {
  const parts: Part[] = [];
  const tiles: [number, number, number][] = [
    // light wood and stone floors: the dark table must not swallow the board when the room is dim
    [-0.12, -0.2, 0xa8865c],
    [0.06, -0.2, 0xc4a274],
    [-0.12, 0.0, 0x8c8c94],
    [0.06, 0.0, 0xa8865c],
    [0.24, 0.0, 0xb89a72],
    [-0.12, 0.2, 0x8c8c94],
    [0.06, 0.2, 0xc4a274],
  ];
  for (const [x, z, c] of tiles) parts.push(box([0.17, 0.006, 0.19], [x, 0.003, z], c));
  for (const [x, z] of [[-0.12, -0.18], [0.04, 0.02], [0.08, -0.22], [-0.1, 0.18]]) parts.push(cyl(0.008, 0.012, [x, 0.012, z], 0x2a2a2a), sph([0.009, 0.014, 0.009], [x, 0.028, z], 0xd8d6cf));
  parts.push(cone(0.025, 0.07, [0.24, 0.04, 0.02], 0x3b4a3a), sph([0.018, 0.018, 0.018], [0.24, 0.08, 0.02], 0x3b4a3a));
  for (let i = 0; i < 6; i++) parts.push(cyl(0.006, 0.003, [-0.2 + i * 0.03, 0.007, 0.33], 0xa3121c));
  parts.push(box([0.17, 0.012, 0.12], [-0.25, 0.008, -0.32], 0x111114), box([0.15, 0.002, 0.1], [-0.25, 0.015, -0.32], 0xbfd6ff, undefined, true));
  const m = buildParts(parts);
  m.group.position.set(...at);
  const screen = m.materials.get(0xbfd6ff)!;
  return {
    object: m.group,
    update: (t) => screen.color.setScalar(0.65 + 0.35 * (0.5 + 0.5 * Math.sin(t / 380) * Math.sin(t / 970))),
    dispose: () => m.dispose(),
  };
}

function bookGame(at: [number, number, number]): LiveEffect {
  const parts: Part[] = [];
  // open scenario book (two pages slightly tilted) with a hex grid drawn as flat hexes
  parts.push(box([0.2, 0.01, 0.28], [-0.1, 0.008, 0], 0xe8dcc0, [0, 0, 0.05]), box([0.2, 0.01, 0.28], [0.1, 0.008, 0], 0xe8dcc0, [0, 0, -0.05]));
  for (let i = 0; i < 12; i++) {
    const [x, z] = [-0.16 + (i % 6) * 0.06 + (Math.floor(i / 6) % 2) * 0.03, -0.06 + Math.floor(i / 6) * 0.09];
    parts.push(cyl(0.028, 0.002, [x, 0.0155, z], i % 4 ? 0xcab890 : 0x9c8c66, [0, Math.PI / 6, 0]));
  }
  // heroes (coloured standees) and monsters (grey standees), each on a black base
  // standees angled 45° so they read from any side of the table
  const st = (x: number, z: number, c: number) => [cyl(0.012, 0.006, [x, 0.017, z], 0x111111), box([0.024, 0.042, 0.004], [x, 0.041, z], c, [0, Math.PI / 4, 0])];
  [[-0.14, -0.05, 0xc0302a], [-0.08, 0.04, 0x2f6fd0], [-0.02, -0.04, 0x3a9a4a], [0.04, 0.05, 0xd0a020]].forEach(([x, z, c]) => parts.push(...st(x, z, c)));
  [[0.1, -0.04], [0.16, 0.03], [0.14, 0.09]].forEach(([x, z]) => parts.push(...st(x, z, 0x8a8d92)));
  // two fans of cards in front of two chairs, damage tokens
  for (const side of [-1, 1])
    for (let i = 0; i < 5; i++) parts.push(box([0.045, 0.002, 0.065], [side * 0.3, 0.004 + i * 0.001, 0.32 + (i - 2) * 0.01], 0xe9e2d0, [0, side * (i - 2) * 0.25, 0]));
  for (let i = 0; i < 5; i++) parts.push(cyl(0.007, 0.003, [0.25 + (i % 3) * 0.02, 0.003, -0.3 + Math.floor(i / 3) * 0.02], 0xa3121c));
  return staticModel(parts, at);
}

function lectura(at: [number, number, number]): LiveEffect {
  // open book and a throw blanket on the west sofa cushion
  const parts: Part[] = [
    box([0.36, 0.03, 0.5], [0, 0.015, 0], 0x8a3b30, [0.06, 0.1, 0.04]),
    box([0.36, 0.031, 0.06], [0, 0.017, -0.12], 0x6b2a22, [0.06, 0.1, 0.04]),
    box([0.1, 0.012, 0.15], [-0.055, 0.042, 0.12], 0xf2ecdc, [0, 0.3, 0.12]),
    box([0.1, 0.012, 0.15], [0.045, 0.042, 0.1], 0xf2ecdc, [0, 0.3, -0.12]),
    box([0.2, 0.004, 0.15], [-0.005, 0.034, 0.11], 0x2a4a7a, [0, 0.3, 0]),
  ];
  return staticModel(parts, at);
}

function taza(glowTex: Texture, at: [number, number, number]): LiveEffect {
  const m = buildParts([cyl(0.04, 0.09, [0, 0.045, 0], 0xf3f0ea), cyl(0.036, 0.004, [0, 0.087, 0], 0x4a2a18), box([0.012, 0.05, 0.03], [0.047, 0.05, 0], 0xf3f0ea)]);
  const group = new Group();
  group.add(m.group);
  const mats: SpriteMaterial[] = [];
  const puffs = Array.from({ length: 6 }, (_, i) => {
    const mat = new SpriteMaterial({ map: glowTex, color: 0xdfe6ee, transparent: true, depthWrite: false, opacity: 0, blending: AdditiveBlending });
    mats.push(mat);
    const s = new Sprite(mat);
    group.add(s);
    return { s, o: i / 6 };
  });
  group.position.set(...at);
  return {
    object: group,
    update(t) {
      for (const p of puffs) {
        const k = ((t / 3000 + p.o) % 1 + 1) % 1;
        p.s.position.set(Math.sin(t / 700 + p.o * 9) * 0.015 * k, 0.1 + k * 0.22, Math.cos(t / 900 + p.o * 7) * 0.012 * k);
        p.s.scale.setScalar(0.03 + k * 0.09);
        (p.s.material as SpriteMaterial).opacity = 0.28 * Math.sin(k * Math.PI);
      }
    },
    dispose() {
      m.dispose();
      mats.forEach((x) => x.dispose());
    },
  };
}

function telefono(glowTex: Texture, at: [number, number, number]): LiveEffect {
  const m = buildParts([box([0.075, 0.009, 0.15], [0, 0.0045, 0], 0x15161a), box([0.066, 0.002, 0.135], [0, 0.0095, 0], 0xcfe2ff, undefined, true)]);
  const screen = m.materials.get(0xcfe2ff)!;
  const haloMat = new SpriteMaterial({ map: glowTex, color: 0x9ec4ff, transparent: true, depthWrite: false, opacity: 0, blending: AdditiveBlending });
  const halo = new Sprite(haloMat);
  halo.scale.setScalar(0.35);
  halo.position.y = 0.03;
  m.group.add(halo);
  m.group.position.set(...at);
  m.group.rotation.y = 0.5;
  return {
    object: m.group,
    update(t) {
      // two notifications, 3 s each, 10 s apart (repeating)
      const on = t % 20000 < 3000 || (t % 20000 > 10000 && t % 20000 < 13000) ? 1 : 0;
      screen.color.setScalar(0.05 + 0.95 * on);
      haloMat.opacity = 0.5 * on;
    },
    dispose() {
      m.dispose();
      haloMat.dispose();
    },
  };
}

// ---------- pets (local: +z forward, y up) ----------

interface PetSpec {
  body: Part[];
  /** hip positions: front-left, front-right, back-left, back-right */
  hips: [number, number, number][];
  leg: { r: number; h: number; color: number; paw: number };
  tail: { parts: Part[]; at: [number, number, number] };
  speed: number;
}

const PETS: Record<PetModel, PetSpec> = {
  // long-haired cat (ragdoll/birman look): cream body, grey-blue points (face, ears, paws, tail), blue eyes, red bow tie
  cat: {
    body: [
      sph([0.075, 0.072, 0.15], [0, 0.13, 0], 0xf1ebe0),
      sph([0.06, 0.065, 0.06], [0, 0.15, 0.11], 0xfbf8f2),
      sph([0.066, 0.06, 0.06], [0, 0.205, 0.16], 0xf1ebe0),
      sph([0.04, 0.034, 0.024], [0, 0.198, 0.205], 0x9aa4b2),
      cone(0.022, 0.045, [-0.038, 0.262, 0.15], 0x7f8998, [0, 0, 0.25]),
      cone(0.022, 0.045, [0.038, 0.262, 0.15], 0x7f8998, [0, 0, -0.25]),
      sph([0.009, 0.009, 0.006], [-0.02, 0.208, 0.226], 0x4a78c8),
      sph([0.009, 0.009, 0.006], [0.02, 0.208, 0.226], 0x4a78c8),
      sph([0.006, 0.005, 0.005], [0, 0.19, 0.232], 0x3a3036),
      cone(0.016, 0.026, [-0.015, 0.152, 0.2], 0xc0202a, [0, 0, Math.PI / 2]),
      cone(0.016, 0.026, [0.015, 0.152, 0.2], 0xc0202a, [0, 0, -Math.PI / 2]),
    ],
    hips: [[-0.035, 0.1, 0.09], [0.035, 0.1, 0.09], [-0.035, 0.1, -0.09], [0.035, 0.1, -0.09]],
    leg: { r: 0.02, h: 0.09, color: 0xe9e2d6, paw: 0x9aa3b0 },
    tail: { parts: [cyl(0.032, 0.2, [0, 0.1, 0], 0xa0a6b0, undefined, 0.02)], at: [0, 0.15, -0.14] },
    speed: 1,
  },
  // small terrier (Yorkshire look): black back and body, tan face, legs and chest, upright tail
  dog: {
    body: [
      sph([0.05, 0.05, 0.11], [0, 0.11, 0], 0x1c1a1a),
      sph([0.042, 0.045, 0.04], [0, 0.1, 0.08], 0xc8904a),
      sph([0.048, 0.046, 0.046], [0, 0.165, 0.12], 0xc8904a),
      sph([0.044, 0.025, 0.04], [0, 0.198, 0.112], 0x1c1a1a),
      sph([0.022, 0.02, 0.03], [0, 0.155, 0.165], 0xd39a55),
      sph([0.007, 0.006, 0.006], [0, 0.16, 0.195], 0x111111),
      cone(0.014, 0.035, [-0.025, 0.215, 0.11], 0xb07a3a, [0, 0, 0.3]),
      cone(0.014, 0.035, [0.025, 0.215, 0.11], 0xb07a3a, [0, 0, -0.3]),
      sph([0.006, 0.006, 0.005], [-0.016, 0.172, 0.16], 0x111111),
      sph([0.006, 0.006, 0.005], [0.016, 0.172, 0.16], 0x111111),
    ],
    hips: [[-0.026, 0.08, 0.065], [0.026, 0.08, 0.065], [-0.026, 0.08, -0.065], [0.026, 0.08, -0.065]],
    leg: { r: 0.014, h: 0.075, color: 0xc8904a, paw: 0xb8803e },
    tail: { parts: [cyl(0.012, 0.07, [0, 0.035, 0], 0x1c1a1a, undefined, 0.006)], at: [0, 0.14, -0.1] },
    speed: 1.2,
  },
  // puppy (Chihuahua look): white, big black upright ears, black patches around the eyes, tiny
  puppy: {
    body: [
      sph([0.034, 0.036, 0.065], [0, 0.075, 0], 0xf6f3ee),
      sph([0.042, 0.04, 0.04], [0, 0.125, 0.07], 0xf6f3ee),
      sph([0.018, 0.016, 0.018], [0, 0.115, 0.105], 0xf2ece4),
      sph([0.005, 0.005, 0.004], [0, 0.118, 0.122], 0x111111),
      cone(0.02, 0.05, [-0.03, 0.17, 0.062], 0x1a1a1a, [0, 0, 0.45]),
      cone(0.02, 0.05, [0.03, 0.17, 0.062], 0x1a1a1a, [0, 0, -0.45]),
      sph([0.014, 0.012, 0.008], [-0.017, 0.13, 0.1], 0x1a1a1a),
      sph([0.014, 0.012, 0.008], [0.017, 0.13, 0.1], 0x1a1a1a),
      sph([0.006, 0.006, 0.005], [-0.017, 0.13, 0.107], 0x050505),
      sph([0.006, 0.006, 0.005], [0.017, 0.13, 0.107], 0x050505),
    ],
    hips: [[-0.018, 0.055, 0.04], [0.018, 0.055, 0.04], [-0.018, 0.055, -0.04], [0.018, 0.055, -0.04]],
    leg: { r: 0.008, h: 0.05, color: 0xf6f3ee, paw: 0xeee8e0 },
    tail: { parts: [cyl(0.008, 0.05, [0, 0.025, 0], 0xf6f3ee, undefined, 0.004)], at: [0, 0.09, -0.06] },
    speed: 1.4,
  },
};

/** A pet's pose at a moment: where (room x/y), facing, and walking / sitting / sleeping (curled up). */
export interface PetPoseIn {
  x: number;
  y: number;
  heading: number;
  state: "walk" | "sit" | "sleep";
  gait: number;
  /** height above the floor (m): up a pet ladder, on a sofa */
  z?: number;
  /** nose up (radians) while it climbs */
  pitch?: number;
  /** leaping onto a sofa or back down (leap.ts) */
  leap?: LeapAt;
  /** how long its steps are, 0 (standing) .. 1 (default) */
  stride?: number;
  /**
   * its gait as ground covered (m; resident-motion.ts) instead of `gait`: each paw stays where it is put while the body
   * goes `ahead` metres and turns `twist` radians over it for each metre of it
   */
  walked?: number;
  ahead?: number;
  twist?: number;
  /** on its way between standing (0) and `sit` (1), whatever its state */
  sitting?: number;
}

export interface PetModel3D {
  root: Group;
  /** places it; `t` (ms) only moves the tail while walking or sitting in a Modo vivo event */
  place(p: PetPoseIn, t?: number): void;
  /** the middle of its head now, in the world, and in `gaze` the way its face looks; a model that cannot tell has none */
  head?(out: Vector3, gaze?: Vector3): Vector3 | undefined;
  dispose(): void;
}

const ANKLE = new Vector3();
/** How far a planted paw goes back from under its hip at the end of a step, as part of the leg's length, and how high it comes forward. */
const STEP_REACH = 0.55;
const STEP_LIFT = 0.28;

/**
 * Where a paw is from under its hip (m, `reach` at the ends of a step): half of the time planted, going back as evenly
 * as the body goes on (`e`: how much gait it is from the middle of the step), half of it coming forward in the air.
 */
function paw(walked: number, reach: number, other: boolean): { e: number; lift: number } {
  const c = walked / (4 * reach) + (other ? 0.5 : 0);
  const k = (c - Math.floor(c)) * 2;
  return k < 1 ? { e: reach * (2 * k - 1), lift: 0 } : { e: reach * Math.cos(Math.PI * (k - 1)), lift: Math.sin(Math.PI * (k - 1)) };
}

const hex = (rgb: [number, number, number]) => (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
const shade = (c: number, k: number) => hex([((c >> 16) & 255) * k, ((c >> 8) & 255) * k, (c & 255) * k].map((v) => Math.max(0, Math.min(255, Math.round(v)))) as [number, number, number]);

/**
 * One pet model. `color` (rgb) replaces its main fur colour (the body's first part, and the legs when they
 * share a tone), keeping the markings. Nothing in it is pickable (taps go through to the room).
 */
export function buildPet(model: PetModel, world: (x: number, y: number, z: number) => [number, number, number], color?: [number, number, number]): PetModel3D {
  const spec = PETS[model];
  const main = spec.body[0].color;
  const tint = (c: number) => (color && c === main ? hex(color) : c);
  const legColor = color && Math.abs(((spec.leg.color >> 16) & 255) - ((main >> 16) & 255)) < 24 ? shade(hex(color), 0.94) : spec.leg.color;
  const root = new Group();
  const body = buildParts(spec.body.map((p) => ({ ...p, color: tint(p.color) })));
  root.add(body.group);
  const disposers = [() => body.dispose()];
  const legs = spec.hips.map((hip) => {
    const leg = buildParts([cyl(spec.leg.r, spec.leg.h, [0, -spec.leg.h / 2, 0], legColor), { shape: "sphere", size: [spec.leg.r * 1.3, spec.leg.r, spec.leg.r * 1.5], pos: [0, -spec.leg.h, spec.leg.r * 0.4], color: spec.leg.paw }]);
    leg.group.position.set(...hip);
    root.add(leg.group);
    disposers.push(() => leg.dispose());
    leg.group.children[1]?.rotation.reorder("ZYX");
    return leg.group;
  });
  const tail = buildParts(spec.tail.parts.map((p) => ({ ...p, color: tint(p.color) })));
  tail.group.position.set(...spec.tail.at);
  tail.group.rotation.x = -0.6;
  root.add(tail.group);
  disposers.push(() => tail.dispose());
  root.traverse((o) => ((o as { raycast?: unknown }).raycast = () => {}));
  const [frontZ, backZ] = [spec.hips[0][2], spec.hips[2][2]];
  // its head: the parts that are both high and far forward (skull, muzzle, ears, eyes)
  const [topY, tipZ] = [1, 2].map((i) => Math.max(...spec.body.map((p) => p.pos[i])));
  const skull = spec.body.filter((p) => p.pos[1] > topY * 0.6 && p.pos[2] > tipZ * 0.45);
  const headAt = skull.reduce((v, p) => v.add(new Vector3(...p.pos)), new Vector3()).divideScalar(skull.length || 1);
  const place = (p: PetPoseIn, t?: number) => {
    const sleep = p.state === "sleep";
    const sit = p.sitting ?? (p.state === "sit" ? 1 : 0);
    const up = 1 - sit;
    const l = p.leap && !sleep ? leapPose(p.leap) : undefined;
    // each pair of legs of a leap: how high its hips are kept, and how far ahead of their paws they are
    const reach = (swing: number, bend: number) => ({ swing, fold: 1 - 0.45 * bend, drop: spec.leg.h * (1 - (1 - 0.45 * bend) * Math.cos(swing)), ahead: spec.leg.h * (1 - 0.45 * bend) * Math.sin(swing) });
    const front = reach(l?.front ?? 0, l?.bendFront ?? 0);
    const back = reach(l?.back ?? 0, l?.bendBack ?? 0);
    const hind = l?.hind ?? 0.5;
    // the paws it stands on stay put: the body goes ahead of them (or sits back) and pitches about them
    const root0 = leapRoot((l?.pitch ?? 0) * up, (backZ - back.ahead) * hind + (frontZ - front.ahead) * (1 - hind));
    const ahead = ((l ? back.ahead * hind + front.ahead * (1 - hind) : 0) + root0.forward) * up;
    root.position.set(...world(p.x + Math.cos(p.heading) * ahead, p.y + Math.sin(p.heading) * ahead, 0.012 + (p.z ?? 0) + root0.lift));
    // room heading (x/y plane) -> rotation about world y, model faces +z; then the nose up
    root.rotation.order = "YXZ";
    root.rotation.y = Math.atan2(Math.cos(p.heading), Math.sin(p.heading));
    root.rotation.x = -(l?.pitch ?? 0) * up;
    // the trunk rests on both pairs of hips
    const drop = ((front.drop + back.drop) / 2) * up;
    const slope = Math.atan2((back.drop - front.drop) * up, frontZ - backZ);
    const hipY = spec.hips[0][1];
    body.group.rotation.x = -0.32 * sit - slope;
    // curled up: the body lies on the floor, the legs folded under it, the tail wrapped around
    body.group.position.y = (sleep ? -spec.leg.h * 0.82 : 0) - drop + hipY * (1 - Math.cos(slope));
    body.group.position.z = hipY * Math.sin(slope);
    body.group.rotation.z = sleep ? 0.18 : 0;
    legs.forEach((g, i) => {
      const hindLeg = i >= 2;
      const r = hindLeg ? back : front;
      g.visible = !sleep;
      const flat = g.children[1]; // the paw keeps level about its ankle
      const swing = l ? r.swing : Math.sin(p.gait + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.55 * (p.stride ?? 1);
      g.rotation.x = sleep ? 0 : swing * up + (hindLeg ? -1.3 : 0.15) * sit;
      g.rotation.z = 0;
      g.scale.y = 1 - (1 - r.fold) * up;
      if (p.walked !== undefined && p.state === "walk" && !l) {
        const h = spec.leg.h;
        const s = paw(p.walked, h * STEP_REACH, i === 1 || i === 2);
        const [ahead, twist] = [(p.ahead ?? 1) * up, (p.twist ?? 0) * up];
        const back = Math.max(-0.7 * h, Math.min(0.7 * h, s.e * (ahead + twist * spec.hips[i][0])));
        const side = Math.max(-0.5 * h, Math.min(0.5 * h, s.e * twist * spec.hips[i][2]));
        const down = h * (1 - STEP_LIFT * s.lift * Math.min(1, ahead + Math.abs(twist) * 0.1));
        const [lean, tilt] = [Math.atan2(back, down), Math.atan2(side, Math.hypot(back, down))];
        g.rotation.x = lean + (hindLeg ? -1.3 : 0.15) * sit;
        g.rotation.z = tilt;
        g.scale.y = Math.hypot(back, side, down) / h;
        flat?.rotation.set(-lean, 0, -tilt);
      } else flat?.rotation.set(0, 0, 0);
      flat?.position.set(0, -spec.leg.h, 0).sub(ANKLE.set(0, -spec.leg.h, 0).applyEuler(flat.rotation));
      g.position.y = spec.hips[i][1] - r.drop * up - (hindLeg ? spec.leg.h * 0.45 * sit : 0);
    });
    tail.group.position.set(spec.tail.at[0], spec.tail.at[1] - (sleep ? spec.leg.h * 0.8 : 0) - drop + spec.tail.at[2] * Math.sin(slope), spec.tail.at[2]);
    tail.group.rotation.x = sleep ? -1.45 : -0.6;
    tail.group.rotation.y = sleep ? 0.9 : 0;
    tail.group.rotation.z = t === undefined || sleep ? 0 : Math.sin(t / (p.state === "sit" ? 520 : 180)) * (p.state === "sit" ? 0.25 : 0.5);
  };
  const head = (out: Vector3, gaze?: Vector3) => {
    body.group.updateWorldMatrix(true, false);
    gaze?.set(0, 0, 1).transformDirection(body.group.matrixWorld);
    return out.copy(headAt).applyMatrix4(body.group.matrixWorld);
  };
  return { root, place, head, dispose: () => disposers.forEach((d) => d()) };
}

function pet(model: PetModel, durationMs: number, world: World, path: [number, number][]): LiveEffect {
  const spec = PETS[model];
  const m = buildPet(model, world);
  const place = (t: number) => m.place(petPose(t * spec.speed > durationMs ? durationMs : t, durationMs, path), t);
  place(0);
  return { object: m.root, update: place, dispose: () => m.dispose() };
}

/** Builds an event's 3D content (printer and TV events are handled by the scene's own systems). */
const GAMES: Record<GameModel, (at: [number, number, number]) => LiveEffect> = { hex: hexGame, tiles: tilesGame, book: bookGame };

export function createLiveEvent(ev: LiveEvent, durationMs: number, glowTex: Texture, room: RoomSpec): LiveEffect | null {
  const world = worldFor(room);
  const table = room.table && world(...room.table);
  if (ev.kind === "game") return table ? GAMES[ev.model](table) : null;
  if (ev.kind === "pet") return room.petPath?.length ? pet(ev.model, durationMs, world, room.petPath) : null;
  const id = ev.id;
  if (id === "lectura") return room.sofa ? lectura(world(...room.sofa.reader)) : null;
  if (id === "taza") return room.mug ? taza(glowTex, world(...room.mug)) : null;
  if (id === "telefono") return room.sofa ? telefono(glowTex, world(...room.sofa.phone)) : null;
  return null;
}
