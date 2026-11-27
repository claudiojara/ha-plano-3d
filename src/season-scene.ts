/**
 * Three.js side of the seasonal decoration (season.ts): one small static object where the pumpkin goes (its
 * spot on the table): Halloween's pumpkin (still, no candle flicker), a little Christmas tree with tiny
 * lights, New Year's bottle and glasses with confetti, a Chilean flag with empanadas for Fiestas Patrias, a
 * vase of flowers in spring. A handful of merged meshes, no lights and no animation; dispose() frees it all.
 */
import { Group } from "three";
import { createAmbienceEffect } from "./ambience-scene";
import type { Part } from "./printer";
import { buildParts } from "./printer-scene";
import type { RoomSpec } from "./room";
import type { Season } from "./season";

export interface SeasonDecor {
  object: Group;
  dispose(): void;
}

const box = (size: Part["size"], pos: Part["pos"], color: number, rot?: Part["rot"], glow?: boolean): Part => ({ shape: "box", size, pos, color, ...(rot ? { rot } : {}), ...(glow ? { glow } : {}) });
const cyl = (r: number, h: number, pos: Part["pos"], color: number, r2 = r, rot?: Part["rot"]): Part => ({ shape: "cyl", size: [r, h, r2], pos, color, ...(rot ? { rot } : {}) });
const sph = (r: number, pos: Part["pos"], color: number, glow?: boolean, sy = r): Part => ({ shape: "sphere", size: [r, sy, r], pos, color, ...(glow ? { glow } : {}) });
const cone = (r: number, h: number, pos: Part["pos"], color: number, rot?: Part["rot"], glow?: boolean): Part => ({ shape: "cone", size: [r, h, r], pos, color, ...(rot ? { rot } : {}), ...(glow ? { glow } : {}) });

/** Local parts (y up, metres, standing on y = 0) per season; Halloween reuses the pumpkin. */
export function decorParts(season: Exclude<Season, "halloween">): Part[] {
  switch (season) {
    case "xmas": {
      const parts: Part[] = [cyl(0.018, 0.05, [0, 0.025, 0], 0x5a3a22), cyl(0.05, 0.03, [0, 0.015, 0], 0xb02a2a, 0.045)];
      const tiers: [number, number, number][] = [
        [0.12, 0.15, 0.1],
        [0.095, 0.13, 0.18],
        [0.065, 0.11, 0.25],
      ];
      for (const [r, h, y] of tiers) parts.push(cone(r, h, [0, y, 0], 0x1f6b3a));
      parts.push(cone(0.018, 0.03, [0, 0.32, 0], 0xffd75a, undefined, true), cone(0.018, 0.03, [0, 0.32, 0], 0xffd75a, [Math.PI, 0, 0], true));
      // tiny lights in a spiral down the tree (unlit dots: no real lights are added)
      const COLORS = [0xff4a3a, 0xffd34a, 0x4aa8ff, 0xffffff, 0x6bff7a];
      for (let i = 0; i < 18; i++) {
        const k = i / 17;
        const y = 0.29 - k * 0.22;
        const r = 0.02 + k * 0.1;
        const a = i * 2.2;
        parts.push(sph(0.008, [Math.cos(a) * r, y, Math.sin(a) * r], COLORS[i % COLORS.length], true));
      }
      parts.push(box([0.06, 0.05, 0.06], [0.13, 0.025, 0.06], 0xc23030, [0, 0.4, 0]), box([0.062, 0.012, 0.062], [0.13, 0.05, 0.06], 0xe8c25a, [0, 0.4, 0]), box([0.05, 0.04, 0.05], [-0.12, 0.02, 0.08], 0x2f5fc0, [0, -0.3, 0]));
      return parts;
    }
    case "newyear": {
      const glass = (x: number, z: number): Part[] => [cyl(0.022, 0.004, [x, 0.002, z], 0xdfe8ee), cyl(0.003, 0.06, [x, 0.032, z], 0xdfe8ee), cyl(0.022, 0.07, [x, 0.097, z], 0xf2d98a, 0.008)];
      const parts: Part[] = [cyl(0.032, 0.17, [0, 0.085, 0], 0x1f3b2a), cyl(0.032, 0.03, [0, 0.185, 0], 0x1f3b2a, 0.014), cyl(0.012, 0.06, [0, 0.225, 0], 0x1f3b2a), cyl(0.014, 0.025, [0, 0.255, 0], 0xd8b24a), box([0.05, 0.05, 0.002], [0, 0.09, 0.033], 0xf4efe2)];
      parts.push(...glass(0.1, 0.03), ...glass(0.07, -0.08));
      const C = [0xff4a7a, 0xffd34a, 0x4ac8ff, 0xb46bff, 0x6bff9a, 0xffffff];
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4;
        const r = 0.08 + ((i * 37) % 13) / 60;
        parts.push(box([0.012, 0.002, 0.008], [Math.cos(a) * r, 0.002, Math.sin(a) * r], C[i % C.length], [0, a, 0]));
      }
      return parts;
    }
    case "fiestas_patrias": {
      // the Chilean flag on a stand, beside a plate of empanadas
      const fx = -0.04;
      const parts: Part[] = [cyl(0.03, 0.012, [fx, 0.006, 0], 0x3a2a1c), cyl(0.004, 0.32, [fx, 0.16, 0], 0x8a6a42), sph(0.008, [fx, 0.322, 0], 0xd8b24a)];
      const W = 0.2;
      const H = 0.13;
      const x0 = fx + 0.004;
      parts.push(box([W, H / 2, 0.003], [x0 + W / 2, 0.3 - H / 4, 0], 0xf4f4f4), box([W, H / 2, 0.003], [x0 + W / 2, 0.3 - (3 * H) / 4, 0], 0xd52b1e), box([H / 2, H / 2, 0.004], [x0 + H / 4, 0.3 - H / 4, 0], 0x0039a6));
      parts.push(box([0.012, 0.012, 0.005], [x0 + H / 4, 0.3 - H / 4, 0], 0xffffff, [0, 0, Math.PI / 4]));
      parts.push(cyl(0.09, 0.008, [0.04, 0.004, 0.13], 0xf2f0ea));
      for (const [x, z, a] of [[0.0, 0.11, 0.3], [0.08, 0.14, -0.5], [0.03, 0.17, 1.2]] as const) parts.push({ shape: "sphere", size: [0.045, 0.02, 0.028], pos: [x, 0.018, z], color: 0xd99a3e, rot: [0, a, 0] });
      return parts;
    }
    case "spring": {
      const parts: Part[] = [cyl(0.035, 0.12, [0, 0.06, 0], 0x7fb3c8, 0.045), cyl(0.028, 0.02, [0, 0.13, 0], 0x7fb3c8, 0.03)];
      const F = [0xff8fb8, 0xffe066, 0xffffff, 0xff6f6f, 0xc49bff, 0xffb35a];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const tilt = 0.28;
        const top: [number, number, number] = [Math.cos(a) * 0.05, 0.27 + (i % 2) * 0.03, Math.sin(a) * 0.05];
        parts.push(cyl(0.003, 0.17, [top[0] / 2, 0.19 + (i % 2) * 0.015, top[2] / 2], 0x3f8a3a, 0.003, [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt]));
        parts.push(sph(0.022, top, F[i], false, 0.014), sph(0.008, [top[0], top[1] + 0.012, top[2]], 0xf5c542));
      }
      parts.push(sph(0.03, [-0.02, 0.15, 0.03], 0x4f9a46, false, 0.012), sph(0.026, [0.03, 0.15, -0.02], 0x4f9a46, false, 0.012));
      return parts;
    }
  }
}

/** The decoration for this room, where the pumpkin goes; null when the room has no such spot (no table). */
export function createSeasonDecor(season: Season, room: RoomSpec): SeasonDecor | null {
  if (!room.pumpkin || !room.table) return null;
  if (season === "halloween") {
    const fx = createAmbienceEffect("pumpkin", room);
    if (!fx) return null;
    fx.still?.(); // a lit candle, still: no flicker loop
    const g = new Group();
    g.add(fx.object);
    return { object: g, dispose: () => fx.dispose() };
  }
  const m = buildParts(decorParts(season));
  const [x, y] = room.pumpkin.spot;
  m.group.position.set(x - room.size.length / 2, room.table[2], y - room.size.depth / 2);
  // facing the room's home camera (like the pumpkin)
  m.group.rotation.y = Math.atan2(room.camera.dirWide[0], room.camera.dirWide[2]);
  m.group.traverse((o) => ((o as { raycast?: unknown }).raycast = () => {}));
  return { object: m.group, dispose: () => m.dispose() };
}
