import { roomToConfig } from "../src/editor-model";
import { describe, expect, it } from "vitest";
import { GENERIC_ROOM, insideRoom, resolveRoom, roomSupports } from "../src/room-config";
import { EXAMPLE_ROOM } from "./example-room";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { resolveConfig } from "../src/layout";
import { BUILTIN_EVENTS, LiveScheduler, liveBlocked, type LiveContext } from "../src/live-mode";

const EVENTS = [...BUILTIN_EVENTS, "game", "pet"];

describe("resolveRoom", () => {
  it("opens: how the room's windows and doors open (swing or slide, per type); omitted, nothing", () => {
    const base = { size: [4, 3.5, 2.4], walls: { east: [{ from: 1, to: 2.5, type: "window" }] } };
    expect(resolveRoom(base).opens).toBeUndefined();
    expect(resolveRoom({ ...base, opens: { window: "slide" } }).opens).toEqual({ window: "slide" });
    expect(resolveRoom({ ...base, opens: { window: "slide", door: "swing" } }).opens).toEqual({ window: "slide", door: "swing" });
    expect(() => resolveRoom({ ...base, opens: "slide" })).toThrow("room.opens must be { window: swing | slide, door: swing | slide }");
    expect(() => resolveRoom({ ...base, opens: { window: "pivot" } })).toThrow("room.opens must be");
    expect(() => resolveRoom({ ...base, opens: { glass: "slide" } })).toThrow("room.opens must be");
  });

  it("omitted or 'generic' is the plain living room, the only built-in; 'my_home' is not a name", () => {
    expect(resolveRoom(undefined)).toBe(GENERIC_ROOM);
    expect(() => resolveRoom("my_home")).toThrow(/room: "my_home" is unknown \(use generic, or describe the room as a mapping; full examples in docs\/examples\/\)/);
    expect(resolveRoom("generic")).toBe(GENERIC_ROOM);
    expect(() => resolveRoom("castillo")).toThrow(/unknown/);
  });

  it("a room of one's own: size, openings (from/to along the wall), furniture and spots", () => {
    const room = resolveRoom({
      size: [4, 3.5, 2.4],
      walls: { north: [{ from: 0.5, to: 1.4, type: "door" }], east: [{ from: 1, to: 2.5, type: "window" }] },
      furniture: [{ name: "sofá", finish: "sofa", boxes: [[1, 3, 2.7, 3.4, 0, 0.45]] }, { box: [0.2, 0.6, 0.2, 0.6, 0, 1.8] }],
      table: [2, 1.5, 0.45],
      sofa: { reader: [1.5, 3, 0.45], phone: [2.5, 3, 0.45] },
      tv: { center: [2, 0.05, 1.3], width: 1.2, height: 0.7 },
      pets: [[0.9, -0.3], [1.5, 1.5]],
      views: [{ name: "Sofá", position: [2, -0.3, 2], target: [2, 3, 0.5] }],
    });
    expect(room.size).toEqual({ length: 4, depth: 3.5, height: 2.4 });
    expect(room.walls.north).toEqual([{ u0: 0.5, u1: 1.4, v0: 0, v1: 2.05, fill: "door" }]);
    expect(room.walls.east).toEqual([{ u0: 1, u1: 2.5, v0: 0.9, v1: 2.1, fill: "window" }]);
    expect(room.furniture[1]).toEqual({ name: "mueble 2", finish: "wood", boxes: [[0.2, 0.6, 0.2, 0.6, 0, 1.8]] });
    expect(room.tv?.screen).toEqual([2, 0.05, 1.3]);
    expect(room.views).toEqual([{ id: "v0", name: "Sofá", position: [2, -0.3, 2], target: [2, 3, 0.5] }]);
    expect(room.camera.radius).toBeGreaterThan(2);
  });

  // the same room as the README's `room:` example
  const README_ROOM = {
    size: [4.5, 3.8, 2.4],
    walls: { south: [{ from: 0.3, to: 1.2, type: "door" }], east: [{ from: 1.0, to: 2.8, type: "window", bottom: 0.9, top: 2.1 }] },
    furniture: [
      { name: "sofá", finish: "sofa", boxes: [[1.2, 3.4, 3.0, 3.8, 0, 0.42], [1.2, 3.4, 3.6, 3.8, 0.42, 0.85]] },
      { name: "TV", finish: "tv", box: [1.6, 3.0, 0, 0.05, 0.9, 1.7] },
    ],
    tv: { center: [2.3, 0.053, 1.3], width: 1.35, height: 0.76 },
    table: [2.3, 2.0, 0.4],
    pumpkin: [2.7, 2.1],
    sofa: { reader: [1.9, 3.3, 0.42], phone: [2.9, 3.3, 0.42] },
    mug: [2.0, 1.9, 0.4],
    pets: [[0.75, 4.1], [0.9, 2.8], [1.6, 2.5]],
    views: [{ name: "TV", position: [2.3, 4.2, 2.3], target: [2.3, 0.3, 1.0] }],
  };

  it("the README example is valid and has every extra but the printer", () => {
    const room = resolveRoom(README_ROOM);
    expect(room.size).toEqual({ length: 4.5, depth: 3.8, height: 2.4 });
    for (const id of [...EVENTS.filter((e) => e !== "printer"), "pumpkin", "window_rain"]) expect(roomSupports(room, id)).toBe(true);
    expect(roomSupports(room, "printer")).toBe(false);
  });

  it("camera, printer, shelf, photos, TV overrides, view ids and the pumpkin's radius", () => {
    const room = resolveRoom({
      size: [4, 3.5, 2.4],
      camera: { target: [-0.2, 0.5, 0], wide: [4, 5, 6], radius: 3 },
      tv: { center: [2, 0.05, 1.3], width: 1.2, height: 0.7, marker: [2, 0.06, 1.8], hit: { at: [2, 0.1, 1.3], size: [1.4, 0.9, 0.2] } },
      pumpkin: { at: [2, 1.5], radius: 0.12 },
      printer: { bed: [3, 3, 0.88], beam_height: 1.1, light: "light.printer_light", view: { position: [2.5, 2.5, 1], target: [3, 3, 0.95] } },
      shelf: [{ box: [0.03, 0.4, 0.6, 1.2, 0.5, 0.86] }, { box: [0.04, 0.4, 0.6, 1.7, 2.0, 2.3], stacks_only: true }],
      photos: ["/local/foto-1.jpg", "/local/foto-2.jpg"],
      views: [{ id: "tv", name: "TV", position: [2, 3.4, 2], target: [2, 0.3, 1] }, { name: "Otra", position: [2, 0, 2], target: [2, 3, 1] }],
    });
    expect(room.camera).toEqual({ target: [-0.2, 0.5, 0], dirWide: [4, 5, 6], dirTall: [7.0, 6.8, 3.4], radius: 3 });
    expect(room.tv?.marker).toEqual([2, 0.06, 1.8]);
    expect(room.tv?.hit).toEqual({ at: [2, 0.1, 1.3], size: [1.4, 0.9, 0.2] });
    expect(room.tv?.spillWall).toEqual(resolveRoom({ size: [4, 3.5, 2.4], tv: { center: [2, 0.05, 1.3], width: 1.2, height: 0.7 } }).tv?.spillWall);
    expect(room.pumpkin).toEqual({ spot: [2, 1.5], radius: 0.12 });
    expect(resolveRoom({ size: [4, 3.5, 2.4], pumpkin: [2, 1.5] }).pumpkin).toEqual({ spot: [2, 1.5], radius: 0.1 });
    expect(room.printer).toEqual({ bed: [3, 3, 0.88], beamY: 1.1, light: "light.printer_light", view: { position: [2.5, 2.5, 1], target: [3, 3, 0.95] } });
    expect(room.shelf).toEqual([
      { x0: 0.03, x1: 0.4, y0: 0.6, y1: 1.2, z0: 0.5, z1: 0.86 },
      { x0: 0.04, x1: 0.4, y0: 0.6, y1: 1.7, z0: 2.0, z1: 2.3, stacksOnly: true },
    ]);
    expect(room.photos).toEqual(["/local/foto-1.jpg", "/local/foto-2.jpg"]);
    expect(room.views.map((v) => v.id)).toEqual(["tv", "v1"]);
  });

  const S = { size: [4, 3, 2.4] };
  it.each([
    [{ ...S, camera: [1, 2, 3] }, /room.camera must be/],
    [{ ...S, camera: { wide: [0, 0, 0] } }, /camera.wide/],
    [{ ...S, camera: { radius: 0 } }, /camera.radius/],
    [{ ...S, tv: { center: [2, 0.05, 1.3], width: 1.2, height: 0.7, marker: [2, 9, 1.8] } }, /room.tv.marker/],
    [{ ...S, tv: { center: [2, 0.05, 1.3], width: 1.2, height: 0.7, spill_wall: { at: [2, 0.06, 1.3], size: [2] } } }, /room.tv.spill_wall/],
    [{ ...S, pumpkin: { at: [2, 1.5], radius: 2 } }, /pumpkin.radius/],
    [{ ...S, pumpkin: [9, 1] }, /pumpkin/],
    [{ ...S, printer: { bed: [3, 2, 0.8], beam_height: 1, light: "switch.printer_plug", view: { position: [2, 2, 1], target: [3, 2, 1] } } }, /printer.light/],
    [{ ...S, printer: { bed: [9, 2, 0.8], beam_height: 1, light: "light.printer_light", view: { position: [2, 2, 1], target: [3, 2, 1] } } }, /printer.bed/],
    [{ ...S, printer: { bed: [3, 2, 0.8], beam_height: 0.5, light: "light.printer_light", view: { position: [2, 2, 1], target: [3, 2, 1] } } }, /beam_height/],
    [{ ...S, printer: { bed: [3, 2, 0.8], beam_height: 1, light: "light.printer_light" } }, /printer.view/],
    [{ ...S, shelf: [{ box: [0, 0.4, 0.6, 1.2, 0.5, 3] }] }, /shelf\[0\].box is outside/],
    [{ ...S, shelf: [[0, 0.4, 0.6, 1.2, 0.5, 0.8]] }, /room.shelf must be/],
    [{ ...S, photos: ["https://example.org/a.jpg"] }, /photos/],
    [{ ...S, photos: ["//example.org/a.jpg"] }, /photos/],
    [{ ...S, photos: ["/\\example.org/a.jpg"] }, /photos/],
    [{ ...S, views: [{ id: "a", name: "A", position: [1, 1, 1], target: [2, 2, 1] }, { id: "a", name: "B", position: [1, 1, 1], target: [2, 2, 1] }] }, /repeated/],
  ])("rejects the new room keys when invalid: %j", (cfg, msg) => {
    expect(() => resolveRoom(cfg)).toThrow(msg);
  });

  it("the README example of the optional keys is valid on top of the README room", () => {
    const room = resolveRoom({
      ...README_ROOM,
      camera: { target: [0, 0.5, 0], wide: [4.8, 4.9, 6.4], tall: [7, 6.8, 3.4], radius: 2.9 },
      tv: { center: [2.3, 0.053, 1.3], width: 1.35, height: 0.76, marker: [2.3, 0.06, 1.8] },
      pumpkin: { at: [2.7, 2.1], radius: 0.12 },
      views: [{ id: "tv", name: "TV", position: [2.3, 4.2, 2.3], target: [2.3, 0.3, 1.0] }],
      printer: { bed: [3.9, 3.4, 0.885], beam_height: 1.09, light: "light.impresora", view: { position: [3.3, 2.95, 0.99], target: [3.9, 3.4, 0.95] } },
      shelf: [{ box: [0.03, 0.4, 0.63, 1.185, 0.525, 0.86] }, { box: [0.04, 0.4, 0.66, 1.74, 2.0, 2.32], stacks_only: true }],
      photos: ["/local/foto-1.jpg", "/local/foto-2.jpg", "/local/foto-3.jpg"],
    });
    expect(room.printer?.light).toBe("light.impresora");
    expect(room.shelf).toHaveLength(2);
    expect(room.photos).toHaveLength(3);
  });

  it.each([
    [{ size: [4, 3] }, /size/],
    [{ size: [0.5, 3, 2.4] }, /size/],
    [{ size: [4, 3, 2.4], walls: { up: [] } }, /unknown/],
    [{ size: [4, 3, 2.4], walls: { north: [{ from: 3, to: 5 }] } }, /along the wall/],
    [{ size: [4, 3, 2.4], walls: { east: [{ from: 1, to: 2, type: "skylight" }] } }, /type/],
    [{ size: [4, 3, 2.4], furniture: [{ boxes: [[1, 0.5, 0, 1, 0, 1]] }] }, /x0 < x1/],
    [{ size: [4, 3, 2.4], furniture: [{ boxes: [[1, 2, 0, 1, 0, 3]] }] }, /outside the room/],
    [{ size: [4, 3, 2.4], furniture: [{ finish: "marble", boxes: [[1, 2, 0, 1, 0, 1]] }] }, /finish/],
    [{ size: [4, 3, 2.4], table: [9, 1, 0.7] }, /table/],
    [{ size: [4, 3, 2.4], pets: [[1, 1]] }, /pets/],
    [{ size: [4, 3, 2.4], tv: { center: [2, 0, 1.3] } }, /room.tv/],
    ["", /unknown/],
    [[1, 2, 3], /mapping/],
  ])("rejects %j", (cfg, msg) => {
    expect(() => resolveRoom(cfg)).toThrow(msg);
  });
});

describe("own colours: furniture color and floor", () => {
  const base = { size: [4, 3, 2.5], furniture: [{ name: "sillón", finish: "sofa", color: "#1F9E9A", box: [1, 2, 1, 2, 0, 0.8] }] };
  it("a piece's color replaces its finish's colour (#rgb or #rrggbb, kept lower case); a bad one is named", () => {
    expect(resolveRoom(base).furniture[0].color).toBe("#1f9e9a");
    expect(resolveRoom({ ...base, furniture: [{ ...base.furniture[0], color: "#abc" }] }).furniture[0].color).toBe("#aabbcc");
    expect(resolveRoom({ ...base, furniture: [{ ...base.furniture[0], color: undefined }] }).furniture[0]).not.toHaveProperty("color");
    for (const color of ["turquesa", "#12345", 0x1f9e9a, "rgb(1,2,3)"]) {
      expect(() => resolveRoom({ ...base, furniture: [{ ...base.furniture[0], color }] })).toThrow(/furniture\[0\]\.color/);
    }
  });
  it("floor: parquet (default), tiles, or tiles with a colour and a tile side", () => {
    expect(resolveRoom(base).floor).toBeUndefined();
    expect(resolveRoom({ ...base, floor: "parquet" }).floor).toEqual({ style: "parquet" });
    expect(resolveRoom({ ...base, floor: "tiles" }).floor).toEqual({ style: "tiles" });
    expect(resolveRoom({ ...base, floor: { style: "tiles", color: "#D8BF98", tile: 0.6 } }).floor).toEqual({ style: "tiles", color: "#d8bf98", tile: 0.6 });
    for (const floor of ["marble", { style: "tiles", tile: 3 }, { style: "tiles", color: "beige" }, { style: "parquet", color: "#ffffff" }, 1]) {
      expect(() => resolveRoom({ ...base, floor })).toThrow(/room\.floor/);
    }
  });
  it("roomToConfig writes them back: resolveRoom gives the same room", () => {
    for (const floor of [undefined, "parquet", "tiles", { style: "tiles", color: "#d8bf98" }, { style: "tiles", tile: 0.3 }]) {
      const room = resolveRoom({ ...base, ...(floor ? { floor } : {}) });
      expect(resolveRoom(JSON.parse(JSON.stringify(roomToConfig(room))))).toStrictEqual(room);
    }
  });
});

describe("roomSupports", () => {
  it("the example home has a place for every event and extra", () => {
    for (const id of [...EVENTS, "pumpkin", "window_rain"]) expect(roomSupports(EXAMPLE_ROOM, id)).toBe(true);
  });

  it("the generic room has no printer; everything else fits", () => {
    expect(roomSupports(GENERIC_ROOM, "printer")).toBe(false);
    for (const id of ["tv", "game", "lectura", "taza", "telefono", "pet", "pumpkin", "window_rain"]) expect(roomSupports(GENERIC_ROOM, id)).toBe(true);
  });

  it("a bare room has none of the extras", () => {
    const bare = resolveRoom({ size: [4, 3, 2.4] });
    for (const id of [...EVENTS, "pumpkin", "window_rain"]) expect(roomSupports(bare, id)).toBe(false);
  });

  it("the generic room and the example home's example room keep their spots, views and furniture inside itself", () => {
    for (const room of [EXAMPLE_ROOM, GENERIC_ROOM]) {
      for (const p of [room.table, room.mug, room.sofa?.reader, room.sofa?.phone, room.tv?.screen]) if (p) expect(insideRoom(p, room)).toBe(true);
      for (const f of room.furniture) for (const b of f.boxes) expect(b[5]).toBeLessThanOrEqual(room.size.height);
    }
  });
});

describe("resolveConfig with a room", () => {
  it("every room starts with no lights, presence, readings or TV, the example home included; its example config fills them", () => {
    const empty = { lights: [], presence: [], readings: [], tv: null };
    expect(resolveConfig({ type: "x" })).toMatchObject({ room: GENERIC_ROOM, ...empty });
    expect(resolveConfig({ type: "x", room: "generic" })).toMatchObject({ room: GENERIC_ROOM, ...empty });
    expect(resolveConfig({ type: "x", room: EXAMPLE_HOME.room })).toMatchObject({ room: EXAMPLE_ROOM, ...empty });
    const home = resolveConfig({ type: "x", ...EXAMPLE_HOME });
    expect(home.room).toStrictEqual(EXAMPLE_ROOM); // the example writes the same room out as a mapping
    expect(home.lights).toHaveLength(EXAMPLE_HOME.lights.length);
  });

  it("a TV config in a room without a TV place is dropped", () => {
    expect(resolveConfig({ type: "x", room: { size: [4, 3, 2.4] }, tv: { entity: "media_player.lg" } }).tv).toBeNull();
    expect(resolveConfig({ type: "x", room: "generic", tv: { entity: "media_player.lg" } }).tv?.entity).toBe("media_player.lg");
  });

  it("lights, presence and readings must be inside the room", () => {
    expect(() => resolveConfig({ type: "x", room: "generic", lights: [{ entity: "light.a", position: [6, 1, 1], kind: "bulb" }] })).toThrow(/outside the room/);
    expect(() => resolveConfig({ type: "x", room: "generic", readings: [{ entity: "sensor.t", position: [9, 1, 1] }] })).toThrow(/outside the room/);
    // a the example home light needs its own position, in any room
    expect(() => resolveConfig({ type: "x", room: "generic", lights: [{ entity: "light.tv_backlight" } as never] })).toThrow(/position/);
    expect(() => resolveConfig({ type: "x", room: EXAMPLE_HOME.room, lights: [{ entity: "light.tv_backlight" } as never] })).toThrow(/position/);
  });
});

describe("Modo vivo in a room without some places", () => {
  const ctx = (supported: readonly string[]): LiveContext => ({ simulating: false, busy: false, sinceUserMs: 1e9, printing: false, hidden: false, powerSaving: false, tvOn: false, supported });

  it("events the room has no place for are blocked", () => {
    expect(liveBlocked("printer", ctx(["tablero"]))).toBe(true);
    expect(liveBlocked("tablero", ctx(["tablero"]))).toBe(false);
  });

  it("random events only pick supported ones, and wait when none fits", () => {
    let t = 0;
    const s = new LiveScheduler(() => 0.99, t);
    t += 60 * 60_000;
    expect(s.tick(t, ctx(["taza"]))?.start?.id).toBe("taza");
    const empty = new LiveScheduler(() => 0.5, 0);
    expect(empty.tick(60 * 60_000, ctx([]))).toBeNull();
  });
});

describe("room.climbs and turned pieces", () => {
  const base = { size: [5, 4, 2.5] };
  it("a climb: from the floor up, inside the room; facing in degrees", () => {
    const r = resolveRoom({ ...base, climbs: [{ name: " Sillón ", path: [[1, 1, 0], [1, 1.5, 0.5]], facing: -90 }] });
    expect(r.climbs![0]).toMatchObject({ name: "Sillón", path: [[1, 1, 0], [1, 1.5, 0.5]] });
    expect(r.climbs![0].heading).toBeCloseTo(-Math.PI / 2);
    expect(() => resolveRoom({ ...base, climbs: [{ name: "x", path: [[1, 1, 0.2], [1, 1.5, 0.5]] }] })).toThrow(/floor/);
    expect(() => resolveRoom({ ...base, climbs: [{ name: "x", path: [[1, 1, 0], [1, 1.5, 0.05]] }] })).toThrow(/up high/);
    expect(() => resolveRoom({ ...base, climbs: [{ name: "x", path: [[1, 1, 0], [9, 1.5, 0.5]] }] })).toThrow(/inside the room/);
    expect(() => resolveRoom({ ...base, climbs: [{ name: "x", path: [[1, 1, 0]] }] })).toThrow(/climbs/);
    // `jump: true`: a leap instead of a ladder, from its first point to its last (the editor keeps it)
    const jump = { ...base, climbs: [{ name: "x", path: [[1, 1, 0], [1, 1.5, 0.5]], jump: true }] };
    expect(resolveRoom(jump).climbs![0].jump).toBe(true);
    expect(roomToConfig(resolveRoom(jump))).toMatchObject({ climbs: jump.climbs });
    expect(r.climbs![0]).not.toHaveProperty("jump");
    expect(() => resolveRoom({ ...base, climbs: [{ name: "x", path: [[1, 1, 0], [1, 1.5, 0.5]], jump: "yes" }] })).toThrow(/jump/);
    expect(() => resolveRoom({ ...base, climbs: [{ name: "x", path: [[1, 1, 0], [1, 1.2, 0.2], [1, 1.5, 0.5]], jump: true }] })).toThrow(/jump/);
    // the editor writes places and climbs back
    const cfg = { ...base, places: [{ name: "Cocina", at: [4, 1] }], climbs: [{ name: "Sillón", path: [[1, 1, 0], [1, 1.5, 0.5]], facing: -90 }] };
    expect(roomToConfig(resolveRoom(cfg))).toMatchObject({ places: cfg.places, climbs: cfg.climbs });
  });
  it("turn: drawn turned about its centre; its boxes cover the turned footprint", () => {
    const r = resolveRoom({ ...base, furniture: [{ element: "escalera_mascota", at: [2, 2], facing: "N", turn: 90 }] });
    const f = r.furniture[0]!;
    expect(f.turn).toEqual({ deg: 90, at: [2, 2] });
    // 0.42 wide x 0.6 deep, a quarter turn: 0.6 along x, 0.42 along y
    const xs = f.boxes!.flatMap((b) => [b[0], b[1]]), ys = f.boxes!.flatMap((b) => [b[2], b[3]]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.42);
    expect(resolveRoom({ ...base, furniture: [{ element: "escalera_mascota", at: [2, 2], turn: 360 }] }).furniture[0]!.turn).toBeUndefined();
    expect(() => resolveRoom({ ...base, furniture: [{ element: "escalera_mascota", at: [2, 2], turn: "derecha" }] })).toThrow(/turn/);
  });
});
