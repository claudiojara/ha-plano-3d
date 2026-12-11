import { afterEach, describe, expect, it } from "vitest";
import { CATALOG } from "../src/catalog";
import { roomToConfig } from "../src/editor-model";
import { checkElement, clearElementFiles, elementFileLoaded, evalExpr, fixtureFrame, frameOf, loadElementFile, partColor, placeElement, registerElementFile, resolveParts, SHARED_FACE_STEP } from "../src/elements";
import { resolveConfig } from "../src/layout";
import { resolveRoom } from "../src/room-config";

afterEach(() => clearElementFiles());

const STOOL = {
  size: [0.4, 0.4, 0.5] as [number, number, number],
  color: "#8a5a32",
  parts: [
    { box: [0, "W", 0, "D", "H-0.04", "H"], color: "$color" },
    { box: [0.02, 0.06, 0.02, 0.06, 0, "H-0.04"], color: "#222222" },
  ],
};

describe("evalExpr", () => {
  it("numbers, the size, + - * / and parentheses", () => {
    const v = { W: 2, D: 1, H: 0.8 };
    expect(evalExpr("W-0.2", v)).toBeCloseTo(1.8);
    expect(evalExpr("D/2", v)).toBe(0.5);
    expect(evalExpr("H*0.5+0.02", v)).toBeCloseTo(0.42);
    expect(evalExpr("(W - D) * 2", v)).toBe(2);
    expect(evalExpr("-W", v)).toBe(-2);
  });
  it("anything else is refused, naming what is allowed", () => {
    for (const bad of ["W+", "X", "alert(1)", "W**2", "1/0"]) expect(() => evalExpr(bad, { W: 1 })).toThrow(/size expression/);
  });
});

describe("frames: where an element's w, d, z land in the room", () => {
  // a 1 × 0.5 footprint at x 2..3, y 1..1.5 (S/N) — E/W turn it: x 2..2.5, y 1..2
  it("facing S: w east, d south; N: w east, d north (from the far side)", () => {
    expect(frameOf(2, 3, 1, 1.5, 0, "S", {}).map(0.1, 0.2, 0.3)).toEqual([2.1, 1.2, 0.3]);
    expect(frameOf(2, 3, 1, 1.5, 0, "N", {}).map(0.1, 0.2, 0.3)).toEqual([2.1, 1.3, 0.3]);
  });
  it("facing E: d east, w south; W: d west (from the far side), w south; z0 lifts it", () => {
    expect(frameOf(2, 2.5, 1, 2, 0, "E", {}).map(0.1, 0.2, 0.3)).toEqual([2.2, 1.1, 0.3]);
    const [x, y, z] = frameOf(2, 2.5, 1, 2, 1.1, "W", {}).map(0.1, 0.2, 0.3);
    expect([x, y]).toEqual([2.3, 1.1]);
    expect(z).toBeCloseTo(1.4);
  });
  it("a fixture's frame is centred on the lamp; CEIL and FLOOR reach the ceiling and the floor", () => {
    const f = fixtureFrame([1, 2, 1.75], 2.5);
    expect(f.vars.CEIL).toBeCloseTo(0.75);
    expect(f.vars.FLOOR).toBe(1.75);
    expect(f.map(0, 0, -1.75)).toEqual([1, 2, 0]);
  });
});

describe("parts", () => {
  const frame = frameOf(0, 1, 0, 1, 0, "S", { W: 1, D: 1, H: 1 });
  it("a box in the room; an empty one is skipped (like the recipes it comes from)", () => {
    const p = resolveParts([{ box: [0, "W/2", 0, 1, 0, 1] }, { box: [0, 0, 0, 1, 0, 1] }], frame, undefined, "e");
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ kind: "box", box: [0, 0.5, 0, 1, 0, 1], at: [0.25, 0.5, 0.5] });
  });
  it("cylinder (ends or centre + height), sphere (scaled), torus, shade, image, clock", () => {
    const p = resolveParts(
      [
        { cylinder: { from: [0.5, 0.5, 0], to: [0.5, 0.5, "H"], radius: 0.02 } },
        { cylinder: { at: [0.5, 0.5, 0.5], height: 0.2, radius_top: 0.1, radius_bottom: 0.05 } },
        { sphere: { at: [0.5, 0.5, 0.5], radius: 0.5, scale: [0.9, 0.9, 1.1] }, wireframe: true },
        { torus: { at: [0.5, 0.5, 0.03], radius: 0.55, tube: 0.025 } },
        { shade: { at: [0.5, 0.5, 1], height: 0.27, width: 0.2 }, glow: true },
        { image: { src: "/local/a.png", rect: [0.1, 0.5, 1, 1.4], d: 0.01 } },
        { clock: { at: [0.5, 0.006, 1.5], radius: 0.18 } },
      ],
      frame,
      undefined,
      "e",
    );
    expect(p.map((x) => x.kind)).toEqual(["cylinder", "cylinder", "sphere", "torus", "shade", "image", "clock"]);
    expect(p[0]).toMatchObject({ from: [0.5, 0.5, 0], to: [0.5, 0.5, 1], radius: [0.02, 0.02] });
    expect(p[1]).toMatchObject({ from: [0.5, 0.5, 0.4], to: [0.5, 0.5, 0.6], radius: [0.1, 0.05] });
    expect(p[2]).toMatchObject({ radii: [0.45, 0.45, 0.55], wireframe: true });
    expect(p[3]).toMatchObject({ radii: [0.55, 0.025, 0], normal: [0, 0, 1] });
    expect(p[4]).toMatchObject({ shade: { height: 0.27, width: 0.2, fins: 9, twist: 0.9, profile: "barrel" }, glow: true });
    expect(p[5]).toMatchObject({ src: "/local/a.png", rect: [0.4, 0.4], at: [0.3, 0.01, 1.2], normal: [0, 1, 0] });
    expect(p[6]).toMatchObject({ rect: [0.36, 0.36] });
  });
  it("colours: #hex, $color and a shade of it ($color*k)", () => {
    expect(partColor("#ABC", undefined, "e")).toBe("#aabbcc");
    expect(partColor("$color", "#804020", "e")).toBe("#804020");
    expect(partColor("$color*0.5", "#804020", "e")).toBe("#402010");
    expect(() => partColor("rojo", "#804020", "e")).toThrow(/e\.color/);
  });
  it("a bad part is named by its place", () => {
    expect(() => resolveParts([{ box: [0, 1, 0, 1, 0] }], frame, undefined, "room.furniture[2]")).toThrow(/room\.furniture\[2\]\.parts\[0\]\.box/);
    expect(() => resolveParts([{ box: [0, 1, 0, 1, 0, 1], sphere: {} }], frame, undefined, "e")).toThrow(/exactly one of/);
    expect(() => resolveParts([{ image: { src: "http://x/a.png", rect: [0, 1, 0, 1] } }], frame, undefined, "e")).toThrow(/starting with \//);
    expect(() => resolveParts([{ box: [0, 1, 0, 1, 0, 1], opacity: 2 }], frame, undefined, "e")).toThrow(/opacity/);
  });
});

describe("placing an element", () => {
  it("at its centre, its own size or another (the expressions stretch), facing and colour", () => {
    const a = placeElement(checkElement(STOOL, "s"), { at: [1, 1], facing: "S" }, "f");
    expect(a.bounds).toEqual([0.8, 1.2, 0.8, 1.2, 0, 0.5]);
    expect(a.parts[0]).toMatchObject({ box: [0.8, 1.2, 0.8, 1.2, 0.46, 0.5], color: "#8a5a32" });
    const b = placeElement(checkElement(STOOL, "s"), { at: [1, 1], size: [0.6, 0.4, 0.7], facing: "E", color: "#1f9e9a" }, "f");
    expect(b.bounds).toEqual([0.8, 1.2, 0.7, 1.3, 0, 0.7]);
    expect(b.parts[0]).toMatchObject({ box: [0.8, 1.2, 0.7, 1.3, 0.66, 0.7], color: "#1f9e9a" });
  });
  it("bad placements are named", () => {
    const d = checkElement(STOOL, "s");
    expect(() => placeElement(d, { at: [1] }, "f")).toThrow(/f\.at/);
    expect(() => placeElement(d, { at: [1, 1], facing: "NE" }, "f")).toThrow(/f\.facing/);
    expect(() => placeElement(d, { at: [1, 1], color: "azul" }, "f")).toThrow(/f\.color/);
    expect(() => checkElement({ size: [1, 1], parts: [] }, "e")).toThrow(/e\.size/);
  });
});

describe("elements in a room", () => {
  const room = { size: [4, 3, 2.5], elements: { banqueta: STOOL } };
  it("furniture by element (inline, a file, the catalog) or by its own parts; its solid boxes stand for it", () => {
    const r = resolveRoom({ ...room, furniture: [{ element: "banqueta", at: [1, 1], name: "Banqueta" }, { parts: [{ box: [2, 3, 0, 0.3, 0, 1], color: "#ffffff" }] }, { element: "sillon", at: [3, 2], facing: "N" }] });
    expect(r.furniture[0]).toMatchObject({ name: "Banqueta", boxes: [[0.8, 1.2, 0.8, 1.2, 0.46, 0.5], [0.82, 0.86, 0.82, 0.86, 0, 0.46]] });
    expect(r.furniture[1]!.parts![0]).toMatchObject({ box: [2, 3, 0, 0.3, 0, 1], color: "#ffffff" });
    expect(r.furniture[2]!.parts!.length).toBeGreaterThan(3);
    expect(() => resolveRoom({ ...room, furniture: [{ element: "nada", at: [1, 1] }] })).toThrow(/no element "nada"/);
    expect(() => resolveRoom({ ...room, furniture: [{ element: "banqueta", at: [9, 1] }] })).toThrow(/outside the room/);
  });
  it("an element file: pending until it is loaded, then its elements are there", async () => {
    const cfg = { size: [4, 3, 2.5], element_files: ["/local/e.json"], furniture: [{ element: "banqueta", at: [1, 1] }] };
    expect(resolveRoom(cfg).pending).toBe(true);
    await loadElementFile("/local/e.json", async () => ({ elements: { banqueta: STOOL } }));
    expect(elementFileLoaded("/local/e.json")).toBe(true);
    const r = resolveRoom(cfg);
    expect(r.pending).toBeFalsy();
    expect(r.furniture[0]!.parts).toHaveLength(2);
  });
  it("a file that fails loads empty: its elements are then unknown, and said so", async () => {
    await loadElementFile("/local/x.json", async () => Promise.reject(new Error("404")));
    expect(() => resolveRoom({ size: [4, 3, 2.5], element_files: ["/local/x.json"], furniture: [{ element: "banqueta", at: [1, 1] }] })).toThrow(/no element/);
  });
  it("a piece hung on a wall fades with it (wall: north | south | east | west)", () => {
    const r = resolveRoom({ size: [4, 3, 2.5], furniture: [{ parts: [{ box: [1, 1.5, 2.98, 3, 1.4, 1.8] }], wall: "south" }] });
    expect(r.furniture[0]!.wall).toBe("south");
    expect(() => resolveRoom({ size: [4, 3, 2.5], furniture: [{ parts: [{ box: [1, 1.5, 2.98, 3, 1.4, 1.8] }], wall: "sur" }] })).toThrow(/\.wall/);
  });
  it("light: bright, wall_color, door_color, cut_height, curtains: false, floor grout; checked and written back", () => {
    const cfg = { size: [4, 3, 2.5], light: "bright", wall_color: "#F1E7D4", door_color: "#b5652a", cut_height: 0.45, curtains: false, floor: { style: "tiles", color: "#e2bf8c", tile: 0.6, grout: "#c99f68" } };
    const r = resolveRoom(cfg);
    expect(r).toMatchObject({ light: "bright", wallColor: "#f1e7d4", doorColor: "#b5652a", cutHeight: 0.45, curtains: false, floor: { grout: "#c99f68" } });
    expect(roomToConfig(r)).toMatchObject({ light: "bright", wall_color: "#f1e7d4", door_color: "#b5652a", cut_height: 0.45, curtains: false });
    expect(() => resolveRoom({ ...cfg, light: "sunny" })).toThrow(/light/);
    expect(() => resolveRoom({ ...cfg, cut_height: 3 })).toThrow(/cut_height/);
    expect(() => resolveRoom({ ...cfg, door_color: "café" })).toThrow(/door_color/);
  });
  it("camera.fit: room frames the whole room box (any card shape); written back; anything else is refused", () => {
    const camera = { target: [0, 0.7, 0], wide: [0.42, 0.95, 1], tall: [1, 1.15, 0.55], radius: 3.4, fit: "room" };
    const r = resolveRoom({ size: [9, 3, 2.5], camera });
    expect(r.camera.fit).toBe("room");
    expect(roomToConfig(r).camera).toEqual(camera);
    expect(() => resolveRoom({ size: [9, 3, 2.5], camera: { ...camera, fit: "all" } })).toThrow(/camera\.fit/);
  });
  it("own pieces are written back as they were given", () => {
    const furniture = [{ element: "banqueta", at: [1, 1], facing: "E" }, { parts: [{ box: [2, 3, 0, 0.3, 0, 1] }], wall: "north" }];
    expect(roomToConfig(resolveRoom({ ...room, furniture })).furniture).toEqual(furniture);
  });
});

describe("lamp fixtures", () => {
  it("lights[].fixture: an element drawn around the lamp, reaching the ceiling and the floor", () => {
    const c = resolveConfig({ type: "x", room: { size: [4, 3, 2.5] }, lights: [{ entity: "light.a", position: [1, 1, 1.75], kind: "pedestal", fixture: "lampara_globo" }] } as never);
    const parts = c.lights[0]!.fixtureParts!;
    expect(parts.some((p) => p.kind === "shade" && p.glow)).toBe(true);
    const base = parts.find((p) => p.kind === "cylinder" && p.radius![1] === 0.15)!;
    expect(base.at[2]).toBeCloseTo(0.0125);
    expect(() => resolveConfig({ type: "x", room: { size: [4, 3, 2.5] }, lights: [{ entity: "light.a", position: [1, 1, 1.75], fixture: "nada" }] } as never)).toThrow(/no element "nada"/);
  });
});

describe("the catalog", () => {
  it("every element is valid, places at its size inside its footprint and keeps its colours to $color", () => {
    expect(Object.keys(CATALOG).length).toBeGreaterThan(10);
    for (const [name, def] of Object.entries(CATALOG)) {
      const d = checkElement(def, name);
      if (name.startsWith("lampara_")) continue; // fixtures: placed around a lamp (above)
      const p = placeElement(d, { at: [5, 5], facing: "S" }, name);
      expect(p.parts.length, name).toBeGreaterThan(0);
      for (const part of p.parts.filter((x) => x.kind === "box")) {
        expect(part.box![0], name).toBeGreaterThanOrEqual(p.bounds[0] - 0.08);
        expect(part.box![1], name).toBeLessThanOrEqual(p.bounds[1] + 0.08);
      }
    }
  });
  it("its pieces stretch: a sofa twice as long keeps its arms and doubles its seat", () => {
    const a = placeElement(CATALOG.sofa!, { at: [5, 5] }, "a");
    const b = placeElement(CATALOG.sofa!, { at: [5, 5], size: [CATALOG.sofa!.size[0] * 2, CATALOG.sofa!.size[1], CATALOG.sofa!.size[2]] }, "b");
    expect(b.bounds[1] - b.bounds[0]).toBeCloseTo(2 * (a.bounds[1] - a.bounds[0]));
    expect(b.parts).toHaveLength(a.parts.length);
  });
  it("registerElementFile validates what it registers", () => {
    expect(() => registerElementFile("/local/bad.json", { roto: { size: [1, 1, 1] } })).toThrow(/roto/);
  });
});

describe("shared faces", () => {
  const frame = frameOf(0, 1, 0, 1, 0, "S", { W: 1, D: 1, H: 1 });
  it("a part listed later covers the earlier one where they share a face (no stripes)", () => {
    // a back panel flush with a side panel and the top board, like a shelf
    const [back, side, top] = resolveParts(
      [
        { box: [0, 0.9, 0, 0.02, 0, 2.1], color: "#b58b52" },
        { box: [0, 0.02, 0, 0.3, 0, 2.1], color: "#c99a5b" },
        { box: [0, 0.9, 0, 0.3, 2.08, 2.1], color: "#c99a5b" },
      ],
      frame,
      undefined,
      "t",
    );
    // the back steps in on every face a later part shares: x = 0, y = 0 and z = 0 (the side), x = 0.9 and z = 2.1 (the top)
    const S = SHARED_FACE_STEP;
    expect(back!.box).toEqual([S, 0.9 - S, S, 0.02, S, 2.1 - S]);
    // the side shares its top with the top board (same look as the board: nothing to settle) and keeps its box
    expect(side!.box).toEqual([0, 0.02, 0, 0.3, 0, 2.1]);
    expect(top!.box).toEqual([0, 0.9, 0, 0.3, 2.08, 2.1]);
  });

  it("leaves parts of the same look, touching parts and thin parts alone", () => {
    const parts = resolveParts(
      [
        { box: [0, 1, 0, 1, 0, 1], color: "#ffffff" },
        { box: [0, 1, 0, 1, 1, 2], color: "#000000" }, // touching: faces look away from each other
        { box: [0, 0.5, 0, 1, 0, 1], color: "#ffffff" }, // same look as the first
        { box: [0, 0.001, 0, 1, 0, 1], color: "#ff0000" }, // too thin to step back
        { box: [0, 0.2, 0, 1, 0, 1], color: "#00ff00" },
      ],
      frame,
      undefined,
      "t",
    );
    expect(parts[1]!.box).toEqual([0, 1, 0, 1, 1, 2]);
    expect(parts[3]!.box!.slice(0, 2)).toEqual([0, 0.001]); // too thin along x: that face stays
    expect(parts[0]!.box![0]).toBe(SHARED_FACE_STEP); // covered by the later green one at x = 0
  });
});
