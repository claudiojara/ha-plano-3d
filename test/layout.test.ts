import { describe, expect, it } from "vitest";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { resolveConfig } from "../src/layout";
import { GENERIC_ROOM } from "../src/room-config";
import { EXAMPLE_ROOM, ROOM } from "./example-room";

// the example home's room, from its example config
const FURNITURE = EXAMPLE_ROOM.furniture;
const WALLS = EXAMPLE_ROOM.walls;
const PHOTO_IMAGES = EXAMPLE_ROOM.photos!;
const TABLE_TOP = EXAMPLE_ROOM.table!;
const { spot: PUMPKIN_SPOT, radius: PUMPKIN_R } = EXAMPLE_ROOM.pumpkin!;

const LIGHTS = EXAMPLE_HOME.lights;

describe("the example home example lights", () => {
  it("has the eight living/dining lights from gen_iso.py plus the printer light, inside the room", () => {
    expect(LIGHTS).toHaveLength(9);
    expect(LIGHTS.map((l) => l.entity)).not.toContain("light.old_lamp"); // removed from the room (2026-11-09)
    for (const l of LIGHTS) {
      const [x, y, z] = l.position;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(ROOM.length);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(ROOM.depth);
      expect(z).toBeLessThanOrEqual(ROOM.height);
    }
    expect(LIGHTS.find((l) => l.entity === "light.tv_backlight")?.kind).toBe("bar");
    expect(LIGHTS.find((l) => l.entity === "light.printer_chamber_light")?.kind).toBe("beam");
  });

  it("puts the cube lamp on the 0.6 m side table (cube 0.2 m centred at 0.7 m)", () => {
    expect(LIGHTS.find((l) => l.entity === "light.cube_lamp")?.position[2]).toBeCloseTo(0.7);
  });
});

describe("resolveConfig", () => {
  it("a bare config is the generic room with no lights, presence, readings or TV, and the default height", () => {
    const c = resolveConfig({ type: "custom:ha-plano-3d-card" });
    expect(c.room).toBe(GENERIC_ROOM);
    expect(c.lights).toEqual([]);
    expect(c.presence).toEqual([]);
    expect(c.readings).toEqual([]);
    expect(c.tv).toBeNull();
    expect(c.height).toBe("420px");
    // and none of the house-dependent options: no actions, TV-following lights, camera or Modo vivo scenes
    expect(c.actions).toEqual([]);
    expect(c.tvLights).toEqual([]);
    expect(c.camera).toBeNull();
    expect(c.liveScenes).toEqual({});
  });

  it("validates tv_lights, camera and live_scenes", () => {
    const c = resolveConfig({
      type: "x",
      tv_lights: ["light.barra"],
      camera: { entity: "camera.puerta", name: "Puerta" },
      live: { games: [{ id: "tablero", model: "hex" }] },
      live_scenes: { tablero: "scene.juego", lectura: "scene.leer" },
    });
    expect(c.tvLights).toEqual(["light.barra"]);
    expect(c.camera).toEqual({ entity: "camera.puerta", name: "Puerta" });
    expect(c.liveScenes).toEqual({ tablero: "scene.juego", lectura: "scene.leer" });
    expect(resolveConfig({ type: "x", camera: "camera.puerta" }).camera).toEqual({ entity: "camera.puerta" });
    expect(() => resolveConfig({ type: "x", tv_lights: "light.barra" as any })).toThrow(/tv_lights/);
    expect(() => resolveConfig({ type: "x", tv_lights: ["switch.barra"] })).toThrow(/`tv_lights` must be a list of light entities/);
    expect(() => resolveConfig({ type: "x", camera: "light.x" })).toThrow(/camera/);
    expect(() => resolveConfig({ type: "x", camera: { entity: "camera.a/../x" } })).toThrow(/`camera.entity`/);
    expect(() => resolveConfig({ type: "x", camera: { entity: "camera.a", name: 3 as any } })).toThrow(/`camera.name`/);
    expect(() => resolveConfig({ type: "x", live: {}, live_scenes: { ajedrez: "scene.x" } })).toThrow(/live_scenes\.ajedrez: unknown Modo vivo event/);
    expect(resolveConfig({ type: "x", live_scenes: { ajedrez: "scene.x", tv: "scene.tv" } }).liveScenes).toEqual({ tv: "scene.tv" }); // no `live:`: unknown ids are dropped
    expect(() => resolveConfig({ type: "x", live_scenes: { game: "script.x" } })).toThrow(/live_scenes\.game must be a scene/);
    expect(() => resolveConfig({ type: "x", live_scenes: ["scene.x"] as any })).toThrow(/live_scenes/);
  });

  it("never fills a light in from the example home: a known entity without position is an error, even in the example home's room", () => {
    const room = EXAMPLE_HOME.room;
    expect(() => resolveConfig({ type: "x", room, lights: [{ entity: "light.floor_lamp" } as any] })).toThrow(/light\.floor_lamp\) needs a position/);
    // the kind still defaults to a plain bulb (not the the example home fixture type)
    const c = resolveConfig({ type: "x", room, lights: [{ entity: "light.floor_lamp", position: [6.85, 2.95, 1.6] } as any] });
    expect(c.lights).toEqual([{ entity: "light.floor_lamp", position: [6.85, 2.95, 1.6], kind: "bulb" }]);
  });

  it("keeps explicit position and kind", () => {
    const c = resolveConfig({ type: "x", lights: [{ entity: "light.floor_lamp", position: [1, 1, 1], kind: "bulb" }] });
    expect(c.lights[0]).toMatchObject({ entity: "light.floor_lamp", position: [1, 1, 1], kind: "bulb" });
  });

  it("validates leds and wled_host of addressable lights", () => {
    const c = resolveConfig({ type: "x", lights: [{ entity: "light.tv_backlight", position: [1, 1, 1], leds: 144, wled_host: "10.0.0.110", wled_secure_host: "wled-tv.example.org" } as any] });
    expect(c.lights[0]).toMatchObject({ leds: 144, wled_host: "10.0.0.110", wled_secure_host: "wled-tv.example.org" });
    expect(() => resolveConfig({ type: "x", lights: [{ entity: "light.tv_backlight", position: [1, 1, 1], leds: 0 } as any] })).toThrow(/leds/);
    expect(() => resolveConfig({ type: "x", lights: [{ entity: "light.tv_backlight", position: [1, 1, 1], wled_host: "http://x/<script>" } as any] })).toThrow(/wled_host/);
    expect(() => resolveConfig({ type: "x", lights: [{ entity: "light.tv_backlight", position: [1, 1, 1], wled_secure_host: "wss://x/ws" } as any] })).toThrow(/wled_secure_host/);
  });

  it("validates brightness_gamma (card and light) and max_intensity", () => {
    const c = resolveConfig({ type: "x", brightness_gamma: 2.0, lights: [{ entity: "light.floor_lamp", position: [1, 1, 1], brightness_gamma: 1.8, max_intensity: 9 } as any] });
    expect(c.brightnessGamma).toBe(2.0);
    expect(c.lights[0]).toMatchObject({ brightness_gamma: 1.8, max_intensity: 9 });
    expect(() => resolveConfig({ type: "x", brightness_gamma: 9 })).toThrow(/brightness_gamma/);
    expect(() => resolveConfig({ type: "x", lights: [{ entity: "light.floor_lamp", position: [1, 1, 1], max_intensity: -1 } as any] })).toThrow(/max_intensity/);
  });

  it("includes the presence sensor only when configured (the example home's FP2 with its six zones)", () => {
    expect(resolveConfig({ type: "x" }).presence).toEqual([]);
    expect(resolveConfig({ type: "x", ...EXAMPLE_HOME }).presence[0].zones).toHaveLength(6);
  });

  it("accepts numeric or CSS height", () => {
    expect(resolveConfig({ type: "x", height: 300 }).height).toBe("300px");
    expect(resolveConfig({ type: "x", height: "60vh" }).height).toBe("60vh");
  });

  it("rejects an unknown entity without position, a non-light entity and a bad kind", () => {
    expect(() => resolveConfig({ type: "x", lights: [{ entity: "light.nope" } as any] })).toThrow(/position/);
    expect(() => resolveConfig({ type: "x", lights: [{ entity: "switch.a", position: [1, 1, 1], kind: "bulb" }] })).toThrow(/light/);
    expect(() => resolveConfig({ type: "x", lights: [{ entity: "light.a", position: [1, 1, 1], kind: "lava" as any }] })).toThrow(/kind/);
    expect(() => resolveConfig({ type: "x", lights: "nope" as any })).toThrow(/list/);
  });
});

describe("wall pictures", () => {
  const canvases = FURNITURE.find((f) => f.name === "cuadros")!.boxes;

  it("is three stacked canvases with a visible gap between them", () => {
    expect(canvases).toHaveLength(3);
    const byHeight = [...canvases].sort((a, b) => b[5] - a[5]);
    for (let i = 1; i < byHeight.length; i++) {
      const gap = byHeight[i - 1][4] - byHeight[i][5];
      expect(gap).toBeGreaterThanOrEqual(0.02);
      expect(gap).toBeLessThanOrEqual(0.05);
    }
  });

  it("hangs on the north wall between the passage and the left sconce, below the ceiling", () => {
    const passage = WALLS.north.find((o) => o.fill === "passage")!;
    for (const [x0, x1, y0, , , z1] of canvases) {
      expect(x0).toBeGreaterThan(passage.u1);
      expect(x1).toBeLessThan(2.3);
      expect(y0).toBeGreaterThan(0); // off the wall plane (no z-fighting)
      expect(z1).toBeLessThan(ROOM.height);
    }
  });

  it("has one photo per canvas, served from HA's /local", () => {
    expect(PHOTO_IMAGES).toHaveLength(canvases.length);
    for (const url of PHOTO_IMAGES) expect(url).toMatch(/^\/local\/.+\.jpg$/);
  });
});

describe("Calabaza on the dining table", () => {
  const table = FURNITURE.find((f) => f.name === "mesa")!.boxes[0];

  it("sits on the table top, fully inside its edges", () => {
    const [x, y] = PUMPKIN_SPOT;
    expect(x - PUMPKIN_R).toBeGreaterThanOrEqual(table[0]);
    expect(x + PUMPKIN_R).toBeLessThanOrEqual(table[1]);
    expect(y - PUMPKIN_R).toBeGreaterThanOrEqual(table[2]);
    expect(y + PUMPKIN_R).toBeLessThanOrEqual(table[3]);
    expect(TABLE_TOP[2]).toBe(table[5]);
  });

  it("stays clear of the board games around the table centre and of the mug", () => {
    // the board-game live events (board, card and role-playing games) reach about 0.36 m from TABLE_TOP (the cards, the dice)
    const [x, y] = PUMPKIN_SPOT;
    const games = { x0: TABLE_TOP[0] - 0.36, x1: TABLE_TOP[0] + 0.36, y0: TABLE_TOP[1] - 0.36, y1: TABLE_TOP[1] + 0.36 };
    const dx = Math.max(games.x0 - x, 0, x - games.x1);
    const dy = Math.max(games.y0 - y, 0, y - games.y1);
    expect(Math.hypot(dx, dy)).toBeGreaterThan(PUMPKIN_R);
    // the steaming mug (Taza humeante) stands at (5.42, 1.5)
    expect(Math.hypot(x - 5.42, y - 1.5)).toBeGreaterThan(0.5);
  });
});
