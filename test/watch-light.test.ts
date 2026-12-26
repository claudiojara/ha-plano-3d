import { AmbientLight, Color, HemisphereLight, MeshBasicMaterial, MeshStandardMaterial, ShaderChunk, type WebGLProgramParametersWithUniforms } from "three";
import { describe, expect, it } from "vitest";
import { ResidentsLayer } from "../src/residents-scene";
import { GENERIC_ROOM } from "../src/room-config";
import { lightThere, softLit, WatchLight, watchLevel, type Lamp } from "../src/watch-light";
import { FILL_COLORS, fillFor } from "../src/daylight";

const lum = (hex: number) => { const c = new Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
const fill = (night: boolean, output: number) => { const f = fillFor(night, output), c = FILL_COLORS[night ? "night" : "day"], mix = (a: number, b: number) => lum(a) + (lum(b) - lum(a)) * f.cool; return { sky: f.intensity * mix(c.sky, c.skyDark), ground: f.intensity * mix(c.ground, c.groundDark) }; };
const lamp = (d: number, k = 6): Lamp => ({ pos: [d, 0, 0], power: k, reach: 4.5 });

describe("the soft light on the resident looked at: how much of it", () => {
  it("measures what the scene gives it: the fill, and the lamps near enough", () => {
    const base = lightThere([0, 0, 0], fill(true, 1), []);
    expect(base).toBeGreaterThan(0);
    expect(lightThere([0, 0, 0], fill(true, 1), [lamp(1)])).toBeGreaterThan(base + 0.5);
    expect(lightThere([0, 0, 0], fill(true, 1), [lamp(3)])).toBeLessThan(lightThere([0, 0, 0], fill(true, 1), [lamp(1)]));
    expect(lightThere([0, 0, 0], fill(true, 1), [lamp(5)])).toBeCloseTo(base, 9); // out of its reach
    expect(Number.isFinite(lightThere([0, 0, 0], fill(true, 1), [lamp(0)]))).toBe(true);
  });

  it("all of it in a dark room, next to nothing by day and none in a bright one", () => {
    const dark = watchLevel(lightThere([0, 0, 0], fill(true, 0.8), []), false);
    expect(dark).toBeGreaterThan(0.8);
    expect(watchLevel(lightThere([0, 0, 0], fill(true, 0), []), false)).toBeGreaterThan(0.4);
    expect(watchLevel(lightThere([0, 0, 0], fill(false, 0), []), true)).toBeLessThan(0.1);
    // by day with the lamps lit there is less fill: a little, less than at night
    expect(watchLevel(lightThere([0, 0, 0], fill(false, 2), []), true)).toBeLessThan(0.5);
    expect(watchLevel(lightThere([0, 0, 0], fill(true, 2), [lamp(0.8)]), false)).toBeLessThan(0.05); // beside a lamp
    expect(watchLevel(2, false)).toBe(0);
    let last = 1;
    for (let e = 0; e < 2; e += 0.02) {
      const l = watchLevel(e, false);
      expect(l).toBeLessThanOrEqual(last + 1e-9);
      expect(last - l).toBeLessThan(0.08); // no step: walking past a lamp does not blink
      last = l;
    }
  });

  it("comes and goes softly, whatever the frame rate, and then rests", () => {
    const at = (dt: number) => {
      const w = new WatchLight();
      const seen: number[] = [];
      for (let t = 0; t < 2; t += dt) (w.step(1, dt), seen.push(w.level));
      return { w, seen };
    };
    const { w, seen } = at(1 / 60);
    expect(seen[0]).toBeLessThan(0.05);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    expect(w.level).toBe(1);
    expect(w.step(1, 1 / 60)).toBe(false); // nothing left to draw
    expect(at(1 / 30).seen[14]).toBeCloseTo(seen[29], 1);
    expect(w.step(0, 1 / 60)).toBe(true);
    for (let i = 0; i < 120; i++) w.step(0, 1 / 60);
    expect(w.level).toBe(0);
    w.step(1, 1 / 60, true); // no motion wanted: at once
    expect(w.level).toBe(1);
  });
});

describe("the soft light on the resident looked at: its material", () => {
  const compile = (m: MeshStandardMaterial) => {
    const sh = { uniforms: {}, vertexShader: "", fragmentShader: "void main() {\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n}" } as unknown as WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(sh, undefined as never);
    return sh;
  };

  it("adds to the diffuse light through a uniform: turning it up compiles nothing", () => {
    const k = { value: 0 };
    const m = new MeshStandardMaterial();
    expect(softLit(m, k)).toBe(true);
    const sh = compile(m);
    expect(Object.values(sh.uniforms)).toContain(k);
    expect(sh.fragmentShader).toMatch(/irradiance \+=/);
    expect(sh.fragmentShader.indexOf("irradiance +=")).toBeGreaterThan(sh.fragmentShader.indexOf("#include <lights_fragment_begin>"));
    const key = m.customProgramCacheKey(), v = m.version;
    k.value = 1;
    expect(m.customProgramCacheKey()).toBe(key);
    expect(m.version).toBe(v);
    // what it hooks on to in this version of three
    expect(ShaderChunk.lights_fragment_begin).toContain("vec3 irradiance =");
    expect(ShaderChunk.lights_fragment_begin).toContain("vec3 geometryNormal =");
  });

  it("leaves unlit and glowing materials alone, and a patched one is patched once", () => {
    const k = { value: 0 };
    expect(softLit(new MeshBasicMaterial(), k)).toBe(false);
    expect(softLit(new MeshStandardMaterial({ emissive: 0x4d9b1a }), k)).toBe(false);
    const m = new MeshStandardMaterial();
    softLit(m, k);
    const f = m.onBeforeCompile;
    softLit(m, k);
    expect(m.onBeforeCompile).toBe(f);
  });
});

describe("the soft light in the room", () => {
  const spot = (x: number) => ({ x, y: 2, heading: 0, pose: "sit" as const });
  const lights = (l: ResidentsLayer, id: string) => l.softLight(id);

  it("only on the one looked at; another one takes it over, and nobody has it at the end", () => {
    const l = new ResidentsLayer(GENERIC_ROOM);
    l.set([{ id: "a", model: "cat" }, { id: "b", model: "dog" }], [spot(1.2), spot(3)]);
    const run = (id: string | undefined, level: number) => { let more = true, n = 0; while (more && n++ < 400) more = l.watch(id, level, 1 / 60); expect(more).toBe(false); };
    run("a", 0.8);
    expect(lights(l, "a")).toBeCloseTo(0.8, 6);
    expect(lights(l, "b")).toBe(0);
    run("b", 0.5);
    expect(lights(l, "a")).toBe(0);
    expect(lights(l, "b")).toBeCloseTo(0.5, 6);
    run(undefined, 0);
    expect(lights(l, "b")).toBe(0);
    // the scene has no light more than before
    let n = 0;
    l.object.traverse((o) => (o as HemisphereLight | AmbientLight & { isLight?: boolean }).isLight && n++);
    expect(n).toBe(0);
    l.dispose();
  });
});
