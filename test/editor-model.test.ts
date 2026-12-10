import { describe, expect, it } from "vitest";
import {
  addAction,
  addLight,
  areaName,
  automatic,
  detectedScenes,
  editorActions,
  editorArea,
  editorLights,
  moveAction,
  personalize,
  removeAction,
  serviceRows,
  setArea,
  updateAction,
  type RawConfig,
  placeLight,
  removeLight,
  roomChoice,
  roomOf,
  roomToConfig,
  setRoomChoice,
  snapToWall,
  stubConfig,
  updateLight,
} from "../src/editor-model";
import type { ActionConfig } from "../src/actions";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import type { HassEntity } from "../src/types";
import { resolveConfig } from "../src/layout";
import { GENERIC_ROOM, resolveRoom } from "../src/room-config";
import { EXAMPLE_ROOM } from "./example-room";

// keys the editor does not edit (YAML-only: actions, tv_lights, camera, live_scenes…): every edit keeps them as they are
const OTHER_KEYS = { presence: [{ name: "FP2", position: [1, 1, 1], zones: [] }], readings: false, actions: [{ name: "x", service: "script.turn_on", target: { entity_id: "script.x" } }], ambience: { pumpkin: true }, power_saving: true, tv_lights: ["light.barra"], camera: { entity: "camera.puerta", name: "Puerta" }, live_scenes: { tablero: "scene.juego" } };

describe("room choice", () => {
  it("reads and writes room: without touching other keys", () => {
    const raw = { type: "custom:ha-plano-3d-card", ...OTHER_KEYS };
    // no room: is the generic room
    expect(roomChoice(raw)).toBe("generic");
    const generic = setRoomChoice(raw, "generic");
    expect(generic).toEqual({ ...raw, room: "generic" });
    expect(roomChoice(generic)).toBe("generic");
    const custom = setRoomChoice(generic, "custom");
    expect(Object.keys(custom).sort()).toEqual(Object.keys(generic).sort());
    expect(roomChoice(custom)).toBe("custom");
    // switching back and forth only touches room:
    expect(setRoomChoice(custom, "generic")).toEqual(generic);
    // a name that is not built in (e.g. an old built-in name) is a room to fix, not a choice
    expect(roomChoice({ room: "my_home" })).toBe("custom");
  });

  it("a custom room starts as an editable copy of the generic room, and keeps its edits", () => {
    const custom = setRoomChoice({}, "custom");
    expect(roomChoice(custom)).toBe("custom");
    const room = resolveRoom(custom.room);
    expect(room.size).toEqual(GENERIC_ROOM.size);
    expect(room.walls).toEqual(GENERIC_ROOM.walls);
    expect(room.furniture).toEqual(GENERIC_ROOM.furniture);
    const edited = { ...custom, room: { ...(custom.room as object), size: [6, 4, 2.5] } };
    expect(setRoomChoice(edited, "custom")).toEqual(edited);
    // the camera framing and the TV's tap target and marker follow the edits (not pinned to the generic room)
    const moved = resolveRoom({ ...(custom.room as object), size: [8, 6, 2.5], tv: { ...((custom.room as { tv: object }).tv), center: [4, 0.053, 1.3] } });
    expect(moved.camera.radius).toBeGreaterThan(GENERIC_ROOM.camera.radius + 1);
    expect(moved.tv?.marker[0]).toBe(4);
    expect(moved.tv?.hit.at[0]).toBe(4);
  });

  it("the example home's example room is exactly what roomToConfig writes for it", () => {
    expect(roomToConfig(EXAMPLE_ROOM)).toEqual(EXAMPLE_HOME.room);
  });

  it.each([
    ["generic", GENERIC_ROOM],
    ["example", EXAMPLE_ROOM],
  ])("roomToConfig writes every part of the %s room: resolveRoom gives back the same room", (_, room) => {
    const cfg = roomToConfig(room);
    expect(resolveRoom(cfg)).toStrictEqual(room);
    // also once stored as plain data (the dashboard's YAML/JSON)
    expect(resolveRoom(JSON.parse(JSON.stringify(cfg)))).toStrictEqual(room);
  });

  it("an invalid room still gives the editor a room to work with", () => {
    expect(roomOf({ room: { size: [1] } })).toBe(GENERIC_ROOM);
    expect(roomOf({ room: "generic" })).toBe(GENERIC_ROOM);
    expect(roomOf({})).toBe(GENERIC_ROOM);
    expect(roomOf({ room: "my_home" })).toBe(GENERIC_ROOM); // no longer a built-in name
    expect(roomOf({ room: EXAMPLE_HOME.room })).toStrictEqual(EXAMPLE_ROOM);
  });
});

describe("lights", () => {
  it("no lights: means no lights, in any room (the example home's are not filled in)", () => {
    expect(editorLights({})).toEqual([]);
    expect(editorLights({ room: EXAMPLE_HOME.room })).toEqual([]);
  });

  it("the example home's configured lights: editing one keeps the others as written", () => {
    const raw = { ...EXAMPLE_HOME } as Record<string, unknown>;
    expect(editorLights(raw)).toEqual(EXAMPLE_HOME.lights);
    const moved = updateLight(raw, 0, { position: [5.5, 3.6, 1.9] });
    expect((moved.lights as unknown[]).length).toBe(EXAMPLE_HOME.lights.length);
    expect(editorLights(moved)[0].position).toEqual([5.5, 3.6, 1.9]);
    expect(editorLights(moved)[1]).toEqual(EXAMPLE_HOME.lights[1]);
    expect(EXAMPLE_HOME.lights[0].position).toEqual([5.55, 3.6, 2.0]); // the example itself is not mutated
    expect(() => resolveConfig({ type: "x", ...(moved as object) } as never)).not.toThrow();
  });

  it("another room starts with no lights; add, update and remove keep the rest of the config", () => {
    const raw = { room: "generic", ...OTHER_KEYS };
    expect(editorLights(raw)).toEqual([]);
    const one = addLight(raw, "light.lampara");
    expect(editorLights(one)).toEqual([{ entity: "light.lampara", position: [2.5, 2, 2], kind: "bulb" }]);
    const kinded = updateLight(one, 0, { kind: "ufo" });
    expect(editorLights(kinded)[0].kind).toBe("ufo");
    expect(removeLight(kinded, 0)).toEqual({ ...raw, lights: [] });
    for (const k of Object.keys(OTHER_KEYS)) expect(kinded[k]).toEqual((OTHER_KEYS as Record<string, unknown>)[k]);
    // what the editor writes is a valid card config
    expect(() => resolveConfig({ type: "x", ...(kinded as object) } as never)).not.toThrow();
  });
});

describe("placing a light with a tap", () => {
  const room = GENERIC_ROOM; // 5 x 4 x 2.5

  it("on the floor: the fixture's usual height", () => {
    expect(placeLight("ufo", { position: [4, 3, 0], surface: "floor" }, room)).toEqual([4, 3, 1.5]);
    expect(placeLight("bar", { position: [1, 0.3, 0], surface: "floor" }, room)).toEqual([1, 0.3, 0.85]);
  });

  it("a pendant tapped on the ceiling hangs ~55 cm below it; on the floor, at its usual 1.9 m", () => {
    expect(placeLight("pendant", { position: [2, 2, 2.5], surface: "ceiling" }, room)).toEqual([2, 2, 1.95]);
    expect(placeLight("pendant", { position: [2, 2, 0], surface: "floor" }, room)).toEqual([2, 2, 1.9]);
  });

  it("on a wall: where it was tapped, snapped onto the wall", () => {
    expect(placeLight("sconce", { position: [1.31, 0.04, 2.03], surface: "wall" }, room)).toEqual([1.31, 0, 2.03]);
  });

  it("a sconce tapped on the floor goes to the nearest wall", () => {
    expect(placeLight("sconce", { position: [4.6, 2, 0], surface: "floor" }, room)).toEqual([5, 2, 2]);
  });

  it("a floor lamp tapped on the sofa stands on the floor there, not snapped to the wall", () => {
    expect(placeLight("ufo", { position: [3.46, 3.92, 0.58], surface: "furniture" }, room)).toEqual([3.46, 3.92, 1.5]);
  });

  it("on the ceiling: hanging just below it; on furniture: standing on it", () => {
    expect(placeLight("ceiling", { position: [2.5, 2, 2.5], surface: "ceiling" }, room)).toEqual([2.5, 2, 2.22]);
    expect(placeLight("cube", { position: [2.5, 2, 0.4], surface: "furniture" }, room)).toEqual([2.5, 2, 0.5]);
  });

  it("snapToWall only moves points close to a wall", () => {
    expect(snapToWall([0.05, 2, 1], room)).toEqual([0, 2, 1]);
    expect(snapToWall([2, 3.95, 1], room)).toEqual([2, 4, 1]);
    expect(snapToWall([2, 2, 1], room)).toEqual([2, 2, 1]);
  });
});

describe("stubConfig", () => {
  it("every home starts with the generic room and no lights (the example home included)", () => {
    expect(stubConfig()).toEqual({ room: "generic" });
    expect(resolveConfig({ type: "x", ...stubConfig() })).toMatchObject({ room: GENERIC_ROOM, lights: [], presence: [], readings: [], tv: null });
  });
});

describe("Escenas: area and actions", () => {
  const ent = (entity_id: string, a: Record<string, unknown> = {}): HassEntity => ({ entity_id, state: "2026-11-01T00:00:00Z", attributes: a, last_changed: "", last_updated: "" });
  const HASS = {
    states: Object.fromEntries(
      [ent("scene.cine", { friendly_name: "Cine", icon: "mdi:movie" }), ent("scene.amigos", { friendly_name: "Amigos" }), ent("scene.cocina"), ent("script.fiesta", { friendly_name: "Fiesta" })].map((e) => [e.entity_id, e]),
    ),
    entities: { "scene.cine": { area_id: "salon" }, "scene.amigos": { area_id: "salon" }, "scene.cocina": { area_id: "cocina" } },
    areas: { salon: { area_id: "salon", name: "Salón" } },
  };
  const OWNER = { type: "custom:ha-plano-3d-card", ...EXAMPLE_HOME } as unknown as RawConfig;
  const actionsOf = (raw: RawConfig) => raw.actions as ActionConfig[];

  it("sets and removes the area (nothing else changes)", () => {
    const raw = { room: "generic", lights: [] };
    expect(setArea(raw, "salon")).toEqual({ ...raw, area: "salon" });
    expect(setArea({ ...raw, area: "salon" }, undefined)).toEqual(raw);
    expect(editorArea({ area: "salon" })).toBe("salon");
    expect(areaName(HASS, "salon")).toBe("Salón");
    expect(areaName(HASS, "x")).toBe("x");
  });
  it("Personalizar writes the detected scenes as explicit actions; Volver a automático removes them", () => {
    const raw = { room: "generic", area: "salon" };
    expect(editorActions(raw)).toBeUndefined();
    expect(detectedScenes(raw, HASS).map((a) => a.name)).toEqual(["Amigos", "Cine"]);
    const custom = personalize(raw, HASS);
    expect(custom.actions).toEqual([
      { name: "Amigos", icon: "mdi:palette", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.amigos" } },
      { name: "Cine", icon: "mdi:movie", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.cine" } },
    ]);
    expect(() => resolveConfig({ type: "x", ...custom } as never)).not.toThrow();
    expect(automatic(custom)).toEqual(raw);
    expect(personalize({ room: "generic" }, HASS).actions).toEqual([]); // no area: an empty explicit list
  });
  it("moving an action up and back gives back the owner's config; effect: actions keep their places", () => {
    const rows = serviceRows(OWNER);
    expect(rows.length).toBe(actionsOf(OWNER).length - actionsOf(OWNER).filter((a) => a.effect).length);
    for (const i of [rows[1], rows[14], rows[rows.length - 1]]) {
      const up = moveAction(OWNER, i, -1);
      expect(up).not.toEqual(OWNER);
      const prev = rows[rows.indexOf(i) - 1];
      expect(moveAction(up, prev, 1)).toEqual(OWNER);
    }
    expect(moveAction(OWNER, rows[0], -1)).toBe(OWNER); // the first one cannot go up
    // the example home has no effect: actions; with one between two rows it stays where it is
    const a = { name: "A", service: "scene.turn_on", target: { entity_id: "scene.a" } };
    const b = { name: "B", service: "scene.turn_on", target: { entity_id: "scene.b" } };
    const focus = { name: "Encuadrar", effect: "focus" };
    const mixed = { actions: [a, focus, b] };
    expect(serviceRows(mixed)).toEqual([0, 2]);
    expect(moveAction(mixed, 2, -1).actions).toEqual([b, focus, a]);
    expect(removeAction(mixed, 0).actions).toEqual([focus, b]);
    expect(updateAction(mixed, 2, { name: "C" }).actions).toEqual([a, focus, { ...b, name: "C" }]);
  });
  it("editing one name changes only that name (mode, panel, roulette keys, stop_with, fade, data stay)", () => {
    const actions = actionsOf(OWNER);
    for (const i of serviceRows(OWNER)) {
      const next = updateAction(OWNER, i, { name: "Otro nombre" });
      const want = actions.map((a, k) => (k === i ? { ...a, name: "Otro nombre" } : a));
      expect(next).toEqual({ ...OWNER, actions: want });
      expect(Object.keys(actionsOf(next)[i])).toEqual(Object.keys(actions[i])); // key order kept
    }
    expect(updateAction(OWNER, 0, { name: "  " })).toEqual(OWNER); // an empty name is ignored
  });
  it("transition is data.transition: set, changed, removed (other data keys stay; an empty data goes)", () => {
    const raw = { actions: [{ name: "A", service: "scene.turn_on", target: { entity_id: "scene.a" }, data: { transition: 3, brightness: 10 } }] };
    expect(actionsOf(updateAction(raw, 0, { transition: 5 }))[0].data).toEqual({ transition: 5, brightness: 10 });
    expect(actionsOf(updateAction(raw, 0, { transition: undefined }))[0].data).toEqual({ brightness: 10 });
    const bare = { actions: [{ name: "A", service: "scene.turn_on", target: { entity_id: "scene.a" }, data: { transition: 3 } }] };
    expect(actionsOf(updateAction(bare, 0, { transition: undefined }))[0]).not.toHaveProperty("data");
    expect(actionsOf(updateAction({ actions: [{ name: "A", service: "scene.turn_on", target: { entity_id: "scene.a" } }] }, 0, { transition: undefined }))[0]).not.toHaveProperty("data");
  });
  it("icon and section are removed when emptied; a new entity of another domain switches the service", () => {
    const raw = { actions: [{ name: "Terror", icon: "mdi:skull", section: "Halloween", service: "script.turn_on", target: { entity_id: "script.t" }, stop_with: "script.d", fade: 0 }] };
    expect(actionsOf(updateAction(raw, 0, { icon: "", section: "" }))[0]).toEqual({ name: "Terror", service: "script.turn_on", target: { entity_id: "script.t" }, stop_with: "script.d", fade: 0 });
    expect(actionsOf(updateAction(raw, 0, { entity: "script.u" }))[0]).toEqual({ ...raw.actions[0], target: { entity_id: "script.u" } });
    const scene = actionsOf(updateAction(raw, 0, { entity: "scene.cine" }))[0];
    expect(scene).toEqual({ name: "Terror", icon: "mdi:skull", section: "Halloween", service: "scene.turn_on", target: { entity_id: "scene.cine" } });
    expect(() => resolveConfig({ type: "x", actions: [scene] } as never)).not.toThrow();
    const back = { actions: [{ name: "Cine", service: "scene.turn_on", target: { entity_id: "scene.cine" }, data: { transition: 3 } }] };
    expect(actionsOf(updateAction(back, 0, { entity: "script.fiesta" }))[0]).toEqual({ name: "Cine", service: "script.turn_on", target: { entity_id: "script.fiesta" } });
  });
  it("Agregar una escena: service from the domain, name from the friendly name; Quitar removes one row", () => {
    const raw = addAction(addAction({ actions: [] }, "scene.cine", HASS), "script.fiesta", HASS);
    expect(raw.actions).toEqual([
      { name: "Cine", icon: "mdi:movie", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.cine" } },
      { name: "Fiesta", section: "Acciones", service: "script.turn_on", target: { entity_id: "script.fiesta" } },
    ]);
    expect(addAction({}, "scene.cocina", HASS).actions).toEqual([{ name: "scene.cocina", icon: "mdi:palette", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.cocina" } }]);
    expect(addAction(raw, "light.a", HASS)).toBe(raw);
    expect(actionsOf(removeAction(raw, 0)).map((a) => a.name)).toEqual(["Fiesta"]);
    const owner = removeAction(OWNER, 3);
    expect(actionsOf(owner)).toEqual(actionsOf(OWNER).filter((_, i) => i !== 3));
  });
});

describe("Opciones › weather and sun", () => {
  it("reads the keys as form data", async () => {
    const { outsideFields } = await import("../src/editor-model");
    expect(outsideFields({})).toEqual({ sun_on: true });
    expect(outsideFields({ weather: "weather.home", sun: { orientation: 90 } })).toEqual({ weather: "weather.home", sun_on: true, sun_orientation: 90 });
    expect(outsideFields({ sun: false })).toEqual({ sun_on: false });
  });
  it("writes only what differs from the defaults, keeping the other keys", async () => {
    const { setOutside } = await import("../src/editor-model");
    expect(setOutside({ title: "x", weather: "weather.a", sun: { orientation: 30 } }, { sun_on: true })).toEqual({ title: "x" });
    expect(setOutside({}, { weather: "weather.b", sun_on: true, sun_orientation: 45 })).toEqual({ weather: "weather.b", sun: { orientation: 45 } });
    expect(setOutside({ sun: { orientation: 45 } }, { sun_on: false, sun_orientation: 45 })).toEqual({ sun: false });
  });
});
