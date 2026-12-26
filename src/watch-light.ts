/**
 * «Ver de cerca», in the dark: a soft light only on the resident looked at. It is not a light of the scene (that would
 * light the room too): its own materials add it to the diffuse light they get, so its colours are those of its fur
 * under white light, with shape. How much depends on what the scene gives it already: nothing by day.
 *
 * The materials bring it from when they are built, turned off by a uniform: turning it up compiles nothing.
 */
import { MeshStandardMaterial, type Material } from "three";
import type { Vec3 } from "./camera-path";

/** A lamp as far as this is concerned: how strong (its intensity × how bright its colour is) and how far it goes (m). */
export interface Lamp {
  pos: Vec3;
  power: number;
  reach: number;
}

/** The part of a lamp's light that a round body gets, seen from any side. */
const ROUND = 0.4;

/** How much light there is on something at `at`: the fill from above and from below, and the lamps (shadows aside). */
export function lightThere(at: Vec3, fill: { sky: number; ground: number }, lamps: readonly Lamp[]): number {
  let e = (fill.sky + fill.ground) / 2;
  for (const l of lamps) {
    const d = Math.hypot(at[0] - l.pos[0], at[1] - l.pos[1], at[2] - l.pos[2]);
    if (d >= l.reach || l.power <= 0) continue;
    const edge = 1 - (d / l.reach) ** 4;
    e += (ROUND * l.power * edge * edge) / Math.max(0.09, d * d);
  }
  return e;
}

/** With this little light it gets all of it, and with that much, none. */
const DARK = 0.3;
const LIT = 1;
/** What the day adds that the fill does not say: the windows. */
const DAY = 0.35;

/** How much of the soft light (0..1) for the light there is. */
export function watchLevel(there: number, day: boolean): number {
  const k = Math.max(0, Math.min(1, (there + (day ? DAY : 0) - DARK) / (LIT - DARK)));
  return 1 - k * k * (3 - 2 * k);
}

/** the time it takes to come or go (s) */
const FADE_S = 0.35;

/** How much of it one resident has now, on its way to what it should have. */
export class WatchLight {
  /** what its materials read: the light added at full strength × the level */
  readonly uniform = { value: 0 };
  level = 0;
  private v = 0;

  /** One frame towards `to`; `still`: at once. True when it changed (there is something to draw). */
  step(to: number, dt: number, still = false): boolean {
    if (this.level === to && !this.v) return false;
    const w = 2 / FADE_S;
    const e = Math.exp(-w * dt);
    const d = this.level - to;
    const t = (this.v + w * d) * dt;
    this.v = (this.v - w * t) * e;
    this.level = to + (d + t) * e;
    if (still || (Math.abs(this.level - to) < 0.004 && Math.abs(this.v) < 0.05)) {
      this.level = to;
      this.v = 0;
    }
    this.uniform.value = this.level * STRENGTH;
    return true;
  }
}

/** The light added at most, in the units of the scene's fill. */
const STRENGTH = 1.1;

/** Above this a material glows by itself. */
const GLOWS = 0.05;

/** From over the viewer's left shoulder, wrapped round the body: the far side gets less, so it keeps its shape. */
const GLSL = `#include <lights_fragment_begin>
#if defined( RE_IndirectDiffuse )
	{
		float watchWrap = 0.5 + 0.5 * dot( geometryNormal, vec3( -0.36, 0.72, 0.593 ) );
		irradiance += uWatch * vec3( 1.0, 0.975, 0.94 ) * ( 0.25 + 0.75 * watchWrap * watchWrap );
	}
#endif`;

/** Gives a material the soft light, off until `k` says so. False when it is not lit by the scene, or glows. */
export function softLit(m: Material, k: { value: number }): boolean {
  if (!(m instanceof MeshStandardMaterial) || Math.max(m.emissive.r, m.emissive.g, m.emissive.b) * m.emissiveIntensity > GLOWS) return false;
  if (m.userData.softLit) return true;
  m.userData.softLit = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWatch = k;
    sh.fragmentShader = `uniform float uWatch;\n${sh.fragmentShader.replace("#include <lights_fragment_begin>", GLSL)}`;
  };
  m.customProgramCacheKey = () => "soft-lit";
  return true;
}
