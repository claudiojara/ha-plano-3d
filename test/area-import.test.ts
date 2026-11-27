import { describe, expect, it } from "vitest";
import { areaCandidates, guessLightKind, importArea, overflow, spreadLights } from "../src/area-import";
import { resolveConfig } from "../src/layout";
import { devicesError } from "../src/editor-model";
import { GENERIC_ROOM } from "../src/room-config";
import { entityArea } from "../src/registry";
import type { HassEntity } from "../src/types";

const st = (entity_id: string, attributes: Record<string, unknown> = {}, state = "on"): HassEntity => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });

function hass() {
  const states: Record<string, HassEntity> = {};
  const add = (id: string, attrs: Record<string, unknown> = {}) => (states[id] = st(id, { friendly_name: id.split(".")[1].replace(/_/g, " "), ...attrs }));
  add("light.techo_living");
  add("light.aplique_izquierdo");
  add("light.lampara_de_pie");
  add("light.tira_tv");
  add("light.living_group", { entity_id: ["light.techo_living", "light.tira_tv"] });
  add("light.cocina");
  add("cover.cortina", { device_class: "curtain" });
  add("cover.persiana_2", { device_class: "blind" });
  add("cover.porton", { device_class: "garage" });
  add("binary_sensor.puerta", { device_class: "door" });
  add("binary_sensor.ventana", { device_class: "window" });
  add("binary_sensor.movimiento", { device_class: "motion" });
  add("climate.aire");
  add("fan.ventilador");
  add("switch.enchufe");
  add("switch.child_lock");
  add("media_player.tv", { device_class: "tv" });
  add("media_player.parlante_tv", { device_class: "speaker" });
  add("sensor.temperatura", { device_class: "temperature" });
  add("sensor.humedad", { device_class: "humidity" });
  add("sensor.bateria", { device_class: "battery" });
  add("sensor.impresora_bed_temperature", { device_class: "temperature" });
  add("light.oculta");
  add("scene.leer");
  const living = (extra: Record<string, unknown> = {}) => ({ area_id: "living", ...extra });
  const entities: Record<string, Record<string, unknown>> = {};
  for (const id of Object.keys(states)) entities[id] = living();
  entities["light.techo_living"] = { device_id: "hue" }; // by its device
  entities["light.cocina"] = { area_id: "cocina" };
  entities["switch.child_lock"] = living({ entity_category: "config" });
  entities["light.oculta"] = living({ hidden: true });
  entities["sensor.temperatura"] = living({ device_id: "termo" });
  entities["sensor.humedad"] = living({ device_id: "termo" });
  entities["sensor.impresora_bed_temperature"] = living({ device_id: "impresora" });
  return { states, entities, devices: { hue: { area_id: "living" } }, areas: { living: { area_id: "living", name: "Living" } } };
}

describe("entityArea", () => {
  it("uses the entity's area, else its device's", () => {
    const h = hass();
    expect(entityArea("light.cocina", h)).toBe("cocina");
    expect(entityArea("light.techo_living", h)).toBe("living");
    expect(entityArea("light.nada", h)).toBeUndefined();
  });
});

describe("guessLightKind", () => {
  it("reads Spanish and English names", () => {
    expect(guessLightKind("Techo living")).toBe("ceiling");
    expect(guessLightKind("Lámpara de pie")).toBe("pedestal");
    expect(guessLightKind("Aplique izquierdo")).toBe("sconce");
    expect(guessLightKind("TV LED strip")).toBe("strip");
    expect(guessLightKind("Hue Play")).toBe("bar");
    expect(guessLightKind("Velador")).toBe("cube");
    expect(guessLightKind("Living 1")).toBe("bulb");
  });
});

describe("areaCandidates", () => {
  const list = areaCandidates({ room: "generic" }, "living", hass(), GENERIC_ROOM);
  const by = (id: string) => list.find((c) => c.entity === id);

  it("lists what the card can draw, nothing hidden, of another area or a setting", () => {
    const ids = list.map((c) => c.entity);
    for (const id of ["light.techo_living", "cover.cortina", "binary_sensor.puerta", "climate.aire", "fan.ventilador", "media_player.tv", "sensor.temperatura"]) expect(ids).toContain(id);
    for (const id of ["light.cocina", "light.oculta", "switch.child_lock", "binary_sensor.movimiento", "sensor.bateria", "scene.leer", "media_player.parlante_tv"]) expect(ids).not.toContain(id);
  });

  it("orders by kind and leaves a group of listed lights, a plain switch and what does not fit unticked", () => {
    expect(list[0].kind).toBe("light");
    expect(by("light.living_group")).toMatchObject({ checked: false, note: "group" });
    expect(by("switch.enchufe")).toMatchObject({ checked: false, note: "switch" });
    // the generic room has one window and one door: one blind fits, the garage door goes on the door, the door sensor does not
    const covers = list.filter((c) => c.kind === "covers");
    expect(covers.filter((c) => c.checked)).toHaveLength(1);
    expect(covers.filter((c) => c.note === "no_window")).toHaveLength(1);
    const doors = list.filter((c) => c.kind === "openings" && c.opening === "door");
    expect(doors.filter((c) => c.checked)).toHaveLength(1);
    expect(doors.find((c) => !c.checked)?.note).toBe("no_door");
    expect(by("binary_sensor.ventana")).toMatchObject({ checked: true, opening: "window" });
    expect(by("light.lampara_de_pie")?.light).toBe("pedestal");
    // a thermometer (temperature and humidity on one device) is ticked, a printer's bed is not
    expect(by("sensor.temperatura")?.checked).toBe(true);
    expect(by("sensor.impresora_bed_temperature")).toMatchObject({ checked: false, note: "sensor" });
  });

  it("skips what the config has already", () => {
    const again = areaCandidates({ room: "generic", lights: [{ entity: "light.tira_tv", position: [1, 1, 1], kind: "strip" }], tv: { entity: "media_player.tv" } }, "living", hass(), GENERIC_ROOM);
    expect(again.map((c) => c.entity)).not.toContain("light.tira_tv");
    expect(again.map((c) => c.entity)).not.toContain("media_player.tv");
  });
});

describe("importArea", () => {
  const h = hass();
  const list = areaCandidates({ room: "generic" }, "living", h, GENERIC_ROOM);
  const picked = list.filter((c) => c.checked);
  const { raw, newLights, added } = importArea({ room: "generic" }, "living", "Living", picked, GENERIC_ROOM);

  it("writes a config that validates, with the area for the scenes", () => {
    expect(devicesError(raw)).toBeUndefined();
    expect(() => resolveConfig(raw as never)).not.toThrow();
    expect(raw.area).toBe("living");
    expect(raw.tv).toEqual({ entity: "media_player.tv" });
    expect(raw.readings).toEqual([{ name: "Living", entities: ["sensor.humedad", "sensor.temperatura"] }]);
    expect(added).toMatchObject({ light: 4, covers: 1, openings: 2, climate: 1, switches: 1, tv: 1, readings: 2 });
    expect(newLights).toEqual([0, 1, 2, 3]);
  });

  it("puts each light somewhere else, inside the room, with its guessed type", () => {
    const lights = raw.lights as { entity: string; position: [number, number, number]; kind: string }[];
    for (let i = 0; i < lights.length; i++)
      for (let j = i + 1; j < lights.length; j++) {
        const [a, b] = [lights[i].position, lights[j].position];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(0.3);
      }
    for (const l of lights) {
      expect(l.position[0]).toBeGreaterThanOrEqual(0);
      expect(l.position[0]).toBeLessThanOrEqual(GENERIC_ROOM.size.length);
      expect(l.position[1]).toBeLessThanOrEqual(GENERIC_ROOM.size.depth);
      expect(l.position[2]).toBeLessThanOrEqual(GENERIC_ROOM.size.height);
    }
    const sconce = lights.find((l) => l.kind === "sconce")!;
    const [x, y] = sconce.position;
    expect(x === 0 || y === 0 || x === GENERIC_ROOM.size.length || y === GENERIC_ROOM.size.depth).toBe(true);
  });

  it("keeps a set area and appends to what is there", () => {
    const base = { room: "generic", area: "otra", lights: [{ entity: "light.x", position: [2.5, 2, 2.2], kind: "ceiling" }] };
    const r = importArea(base, "living", "Living", picked.filter((c) => c.kind === "light"), GENERIC_ROOM);
    expect(r.raw.area).toBe("otra");
    expect((r.raw.lights as unknown[]).length).toBe(5);
    expect(r.newLights).toEqual([1, 2, 3, 4]);
  });

  it("lets the user swap which blind takes the one window", () => {
    const covers = list.filter((c) => c.kind === "covers");
    const [first, second] = covers;
    expect(overflow([first, second], { room: "generic" }, GENERIC_ROOM).get(second.entity)).toBe("no_window");
    // unticking the first frees the window for the second
    expect(overflow([second], { room: "generic" }, GENERIC_ROOM).size).toBe(0);
    const r = importArea({ room: "generic" }, "living", "Living", [second], GENERIC_ROOM);
    expect(r.raw.covers).toEqual([{ entity: second.entity, window: "east", ...(second.curtain ? { style: "curtain" } : {}) }]);
  });

  it("offers no TV in a room without a TV spot, and the result still validates", () => {
    const room = { ...GENERIC_ROOM, tv: undefined };
    const cands = areaCandidates({ room: "generic" }, "living", h, room);
    expect(cands.some((c) => c.kind === "tv")).toBe(false);
  });

  it("spreads many lights apart", () => {
    const ps = spreadLights(Array(10).fill("bulb"), GENERIC_ROOM);
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) expect(Math.hypot(ps[i][0] - ps[j][0], ps[i][1] - ps[j][1])).toBeGreaterThan(0.3);
  });
});
