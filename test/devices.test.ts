import { describe, expect, it } from "vitest";
import {
  applyDeviceCall,
  climateControls,
  climateLook,
  coverCall,
  coverClosed,
  coverControls,
  coverPositionCall,
  deviceVisual,
  fanControls,
  fanSpeed,
  FAN_SPIN_MS,
  FAN_STOP_MS,
  findOpening,
  furnitureTop,
  leafTravel,
  SLIDE_OVERLAP,
  slideLeaves,
  openingName,
  openingNames,
  openingOpen,
  resolveDevices,
  sameVisual,
  stepTarget,
  switchCall,
  stringBulbs,
  icicleBulbs,
  WARM_WHITE,
  twinkle,
} from "../src/devices";
import { deviceIcon } from "../src/device-panels";
import { resolveConfig } from "../src/layout";
import { GENERIC_ROOM, resolveRoom } from "../src/room-config";
import type { HassEntity } from "../src/types";

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({
  entity_id,
  state,
  attributes,
  last_changed: "2026-11-01T10:00:00Z",
  last_updated: "2026-11-01T10:00:00Z",
});

/** a room with two windows on the east wall (and a glass pane between them) and two doors */
const ROOM = resolveRoom({
  size: [5, 4, 2.5],
  walls: {
    east: [
      { from: 0.4, to: 1.4, type: "window" },
      { from: 1.5, to: 1.7, type: "glass" },
      { from: 2.0, to: 3.6, type: "window" },
    ],
    south: [{ from: 0.3, to: 1.2, type: "door" }],
    north: [{ from: 4.0, to: 4.8, type: "door" }],
  },
  furniture: [{ name: "mesa", finish: "oak", boxes: [[1, 2, 1, 2, 0.7, 0.75], [1.1, 1.2, 1.1, 1.2, 0, 0.7]] }],
});

describe("openings by name", () => {
  it("names a wall's first opening by the wall and the next ones with :n, in the room's order", () => {
    expect(openingNames(ROOM, "window").map((o) => o.name)).toEqual(["east", "east:2"]);
    expect(findOpening(ROOM, "window", "east:2")).toEqual({ wall: "east", index: 2, type: "window" });
    expect(findOpening(ROOM, "window", "east:1")).toEqual({ wall: "east", index: 0, type: "window" });
    expect(findOpening(ROOM, "door", "north")).toEqual({ wall: "north", index: 0, type: "door" });
    expect(findOpening(ROOM, "window", "east:3")).toBeUndefined();
    expect(findOpening(ROOM, "window", "west")).toBeUndefined();
    expect(findOpening(ROOM, "door", "east")).toBeUndefined();
    expect(openingName(ROOM, { wall: "east", index: 2, type: "window" })).toBe("east:2");
  });

  it("puts a furniture indicator on top of the piece, in its middle", () => {
    expect(furnitureTop(ROOM.furniture[0])).toEqual([1.5, 1.5, 0.75]);
    // the generic sofa: on its seat, not on the backrest
    expect(furnitureTop(GENERIC_ROOM.furniture.find((f) => f.name === "sofá")!)).toEqual([2.5, 3.55, 0.42]);
  });
});

describe("resolveDevices", () => {
  it("is empty without the keys (nothing new appears)", () => {
    expect(resolveDevices({}, GENERIC_ROOM)).toEqual([]);
    expect(resolveConfig({ type: "x" }).devices).toEqual([]);
  });

  it("resolves the four keys into one list, with the defaults", () => {
    const d = resolveDevices(
      {
        covers: [{ entity: "cover.persiana", window: "east:2" }, { entity: "cover.cortina", window: "east", style: "curtain", name: "Cortina" }],
        openings: [{ entity: "binary_sensor.puerta", door: "south" }, { entity: "cover.garaje", door: "north" }],
        climate: [{ entity: "climate.aire", position: [0.1, 2, 2.1] }, { entity: "climate.estufa", position: [4, 0.1, 0] }, { entity: "climate.panel", furniture: "mesa", type: "heater" }],
        switches: [{ entity: "fan.ventilador", position: [4, 3, 0] }, { entity: "switch.cafetera", furniture: "mesa", tap_action: "toggle" }, { entity: "input_boolean.modo_cine", position: [1, 1, 1] }],
      },
      ROOM,
    );
    expect(d).toEqual([
      { kind: "cover", entity: "cover.persiana", opening: { wall: "east", index: 2, type: "window" }, style: "blind" },
      { kind: "cover", entity: "cover.cortina", name: "Cortina", opening: { wall: "east", index: 0, type: "window" }, style: "curtain" },
      { kind: "opening", entity: "binary_sensor.puerta", opening: { wall: "south", index: 0, type: "door" } },
      { kind: "opening", entity: "cover.garaje", opening: { wall: "north", index: 0, type: "door" } },
      { kind: "climate", entity: "climate.aire", position: [0.1, 2, 2.1], unit: "ac" },
      { kind: "climate", entity: "climate.estufa", position: [4, 0.1, 0], unit: "heater" },
      { kind: "climate", entity: "climate.panel", furniture: "mesa", unit: "heater" },
      { kind: "switch", entity: "fan.ventilador", position: [4, 3, 0] },
      { kind: "switch", entity: "switch.cafetera", furniture: "mesa", tap_action: "toggle" },
      { kind: "switch", entity: "input_boolean.modo_cine", position: [1, 1, 1] },
    ]);
  });

  it("explains what is wrong, naming what the room has", () => {
    const err = (cfg: Record<string, unknown>) => () => resolveDevices(cfg, ROOM);
    expect(err({ covers: { entity: "cover.x" } })).toThrow("`covers` must be a list");
    expect(err({ covers: [{ entity: "light.x", window: "east" }] })).toThrow("covers[0].entity must be a cover.* entity");
    expect(err({ openings: [{ entity: "sensor.x", door: "south" }] })).toThrow("binary_sensor.* or cover.*");
    expect(err({ covers: [{ entity: "cover.x" }] })).toThrow("covers[0] needs window: <wall> (windows: east, east:2)");
    expect(err({ covers: [{ entity: "cover.x", window: "west" }] })).toThrow('covers[0].window: "west" is not a window of the room (windows: east, east:2;');
    expect(err({ covers: [{ entity: "cover.x", door: "south" }] })).toThrow("a garage or door cover goes under openings:");
    expect(err({ openings: [{ entity: "binary_sensor.x", door: "south", window: "east" }] })).toThrow("doors: north, south");
    expect(err({ covers: [{ entity: "cover.x", window: "east", style: "shutter" }] })).toThrow("style must be blind or curtain");
    expect(err({ climate: [{ entity: "climate.x" }] })).toThrow("climate[0] needs furniture: <name> or position: [x, y, z] (furniture: mesa)");
    expect(err({ climate: [{ entity: "climate.x", furniture: "sofá" }] })).toThrow('"sofá" is not a piece of furniture of the room (mesa)');
    expect(err({ climate: [{ entity: "climate.x", position: [9, 1, 1] }] })).toThrow("climate[0].position is outside the room");
    expect(err({ climate: [{ entity: "climate.x", position: [1, 1, 1], furniture: "mesa" }] })).toThrow("not both");
    expect(err({ climate: [{ entity: "climate.x", position: [1, 1, 1], type: "split" }] })).toThrow("type must be ac");
    expect(err({ switches: [{ entity: "switch.x", position: [1, 1, 1], tap_action: "more" }] })).toThrow("switches[0].tap_action must be panel or toggle");
    expect(err({ switches: [{ entity: "switch.x", position: [1, 1, 1] }, { entity: "switch.x", furniture: "mesa" }] })).toThrow("already on the card");
    expect(err({ openings: [{ entity: "binary_sensor.a", door: "south" }, { entity: "binary_sensor.b", door: "south" }] })).toThrow("openings[1]: that door already has binary_sensor.a under openings");
    expect(err({ switches: [{ entity: "switch.x", position: [1, 1, 0], style: "lamp" }] })).toThrow("switches[0].style must be plug, xmas_tree, xmas_lights, xmas_window");
    expect(err({ switches: [{ entity: "fan.x", position: [1, 1, 0], style: "xmas_tree" }] })).toThrow("not a fan");
    // a blind and a window sensor share a window
    expect(resolveDevices({ covers: [{ entity: "cover.a", window: "east" }], openings: [{ entity: "binary_sensor.v", window: "east" }] }, ROOM)).toHaveLength(2);
  });

  it("is checked by resolveConfig against the card's room", () => {
    expect(() => resolveConfig({ type: "x", covers: [{ entity: "cover.x", window: "north" }] } as never)).toThrow("windows: east");
    expect(resolveConfig({ type: "x", covers: [{ entity: "cover.x", window: "east" }] } as never).devices).toHaveLength(1);
  });
});

describe("sliding doors and windows", () => {
  it("swing by default; style: slide per opening, else the room's opens for its type", () => {
    const [door, win] = resolveDevices({ openings: [{ entity: "binary_sensor.p", door: "south" }, { entity: "binary_sensor.v", window: "east" }] }, ROOM);
    expect(door).toEqual({ kind: "opening", entity: "binary_sensor.p", opening: { wall: "south", index: 0, type: "door" } });
    expect(win.opens).toBeUndefined();
    const room = { ...ROOM, opens: { window: "slide" as const } };
    const [d2, w2, w3] = resolveDevices(
      { openings: [{ entity: "binary_sensor.p", door: "south" }, { entity: "binary_sensor.v", window: "east" }, { entity: "binary_sensor.w", window: "east:2", style: "swing" }] },
      room,
    );
    expect(d2.opens).toBeUndefined();
    expect(w2.opens).toBe("slide");
    expect(w3.opens).toBeUndefined(); // its own style wins over the room's
    expect(resolveDevices({ openings: [{ entity: "cover.g", door: "north", style: "slide" }] }, ROOM)[0].opens).toBe("slide");
  });

  it("open_amount: a binary sensor's on, 0.05..1; not for a cover", () => {
    const [w] = resolveDevices({ openings: [{ entity: "binary_sensor.v", window: "east", style: "slide", open_amount: 0.3 }] }, ROOM);
    expect(w.openAmount).toBe(0.3);
    const err = (cfg: Record<string, unknown>) => () => resolveDevices(cfg, ROOM);
    expect(err({ openings: [{ entity: "binary_sensor.v", window: "east", style: "sliding" }] })).toThrow("openings[0].style must be swing (a leaf on its hinge) or slide");
    expect(err({ openings: [{ entity: "binary_sensor.v", window: "east", open_amount: 0 }] })).toThrow("open_amount must be 0.05..1");
    expect(err({ openings: [{ entity: "cover.g", door: "north", open_amount: 0.5 }] })).toThrow("open_amount is for a binary_sensor");
  });

  it("leafTravel: on goes open_amount of the way (default all of it); a cover by its position", () => {
    const sensor = { kind: "opening" as const, entity: "binary_sensor.v", openAmount: 0.3 };
    expect(leafTravel(sensor, 1)).toBeCloseTo(0.3);
    expect(leafTravel(sensor, 0)).toBe(0);
    expect(leafTravel({ kind: "opening", entity: "binary_sensor.v" }, 1)).toBe(1);
    expect(leafTravel({ kind: "opening", entity: "cover.g", openAmount: 0.3 }, 0.4)).toBeCloseTo(0.4);
  });

  it("slideLeaves: the moving leaf slides from the from side over the fixed one; open, about half the vano is free", () => {
    const closed = slideLeaves(2, 0);
    const leaf = 1 + SLIDE_OVERLAP / 2;
    expect(closed.moving[0]).toBe(0);
    expect(closed.moving[1]).toBeCloseTo(leaf);
    expect(closed.fixed[0]).toBeCloseTo(2 - leaf);
    expect(closed.fixed[1]).toBe(2);
    expect(closed.gap).toBe(0);
    const open = slideLeaves(2, 1);
    expect(open.moving[0]).toBeCloseTo(open.fixed[0]);
    expect(open.moving[1]).toBeCloseTo(2);
    expect(open.gap).toBeCloseTo(2 - leaf);
    expect(slideLeaves(2, 0.5).gap).toBeCloseTo((2 - leaf) / 2);
    expect(slideLeaves(2, 3).moving).toEqual(open.moving); // clamped
  });
});

describe("what the scene shows", () => {
  it("covers: current_position, else open / closed", () => {
    expect(coverClosed(st("cover.a", "open", { current_position: 30 }))).toBeCloseTo(0.7);
    expect(coverClosed(st("cover.a", "closed"))).toBe(1);
    expect(coverClosed(st("cover.a", "opening"))).toBe(0);
    expect(coverClosed(st("cover.a", "unavailable"))).toBe(0);
  });

  it("openings: a binary sensor on is open; a cover by its position", () => {
    expect(openingOpen(st("binary_sensor.p", "on"))).toBe(1);
    expect(openingOpen(st("binary_sensor.p", "off"))).toBe(0);
    expect(openingOpen(st("cover.g", "open", { current_position: 40 }))).toBeCloseTo(0.4);
    expect(openingOpen(st("cover.g", "closed"))).toBe(0);
    expect(openingOpen(undefined)).toBe(0);
  });

  it("climate: the mode's colour family, active unless idle", () => {
    expect(climateLook(st("climate.a", "cool", { hvac_action: "cooling" }))).toEqual({ look: "cool", active: true });
    expect(climateLook(st("climate.a", "heat", { hvac_action: "idle" }))).toEqual({ look: "heat", active: false });
    expect(climateLook(st("climate.a", "heat_cool", { hvac_action: "heating" }))).toEqual({ look: "heat", active: true });
    expect(climateLook(st("climate.a", "fan_only"))).toEqual({ look: "fan", active: true });
    expect(climateLook(st("climate.a", "off"))).toEqual({ look: "off", active: false });
    expect(climateLook(st("climate.a", "unavailable"))).toEqual({ look: "off", active: false });
  });

  it("deviceVisual and sameVisual (the scene only hears about real changes)", () => {
    const sw = { kind: "switch" as const, entity: "switch.a", position: [1, 1, 1] as [number, number, number] };
    const on = deviceVisual(sw, st("switch.a", "on"));
    expect(on).toEqual({ available: true, amount: 1 });
    expect(sameVisual(on, deviceVisual(sw, st("switch.a", "on", { other: 1 })))).toBe(true);
    expect(sameVisual(on, deviceVisual(sw, st("switch.a", "off")))).toBe(false);
    expect(sameVisual(undefined, on)).toBe(false);
    expect(deviceVisual(sw, undefined)).toEqual({ available: false, amount: 0 });
  });
});

describe("controls from HA's attributes", () => {
  it("cover features: open 1, close 2, set position 4, stop 8; none written means open/close", () => {
    expect(coverControls(st("cover.a", "open", { supported_features: 15 }))).toEqual({ open: true, close: true, stop: true, position: true });
    expect(coverControls(st("cover.a", "open", { supported_features: 3 }))).toEqual({ open: true, close: true, stop: false, position: false });
    expect(coverControls(st("cover.a", "open"))).toEqual({ open: true, close: true, stop: false, position: false });
  });

  it("fan features: speed 1, oscillate 2", () => {
    expect(fanControls(st("fan.a", "on", { supported_features: 3 }))).toEqual({ speed: true, oscillate: true });
    expect(fanControls(st("fan.a", "on", { supported_features: 48 }))).toEqual({ speed: false, oscillate: false });
  });

  it("climate: modes, fan modes, target, range and step", () => {
    const c = climateControls(st("climate.a", "cool", { hvac_modes: ["off", "cool", "heat"], fan_modes: ["auto", "low"], temperature: 23, current_temperature: 25.5, min_temp: 16, max_temp: 30, target_temp_step: 1 }));
    expect(c).toEqual({ modes: ["off", "cool", "heat"], fanModes: ["auto", "low"], target: 23, range: null, current: 25.5, min: 16, max: 30, step: 1 });
    const r = climateControls(st("climate.a", "heat_cool", { temperature: null, target_temp_low: 19, target_temp_high: 24 }));
    expect(r.target).toBeNull();
    expect(r.range).toEqual([19, 24]);
    expect(r.step).toBe(0.5);
    expect(climateControls(st("climate.a", "heat", { temperature_unit: "°F" })).step).toBe(1);
  });

  it("stepTarget stays on the step and inside the range", () => {
    const c = { min: 16, max: 30, step: 0.5 };
    expect(stepTarget(22, 1, c)).toBe(22.5);
    expect(stepTarget(22.3, -1, c)).toBe(22);
    expect(stepTarget(30, 1, c)).toBe(30);
    expect(stepTarget(16, -1, c)).toBe(16);
  });
});

describe("service calls and their simulation", () => {
  it("turns climate on and off with turn_on / turn_off only where declared, else with the hvac mode", async () => {
    const { climatePowerCall } = await import("../src/devices");
    const full = st("climate.a", "off", { hvac_modes: ["off", "cool", "heat"], supported_features: 385 });
    expect(climatePowerCall("climate.a", full, true)).toEqual({ domain: "climate", service: "turn_on", data: { entity_id: "climate.a" } });
    expect(climatePowerCall("climate.a", full, false).service).toBe("turn_off");
    const old = st("climate.a", "cool", { hvac_modes: ["off", "cool", "heat"], supported_features: 1 });
    expect(climatePowerCall("climate.a", old, false)).toEqual({ domain: "climate", service: "set_hvac_mode", data: { entity_id: "climate.a", hvac_mode: "off" } });
    expect(climatePowerCall("climate.a", old, true).data.hvac_mode).toBe("cool");
  });

  it("builds the calls HA expects", () => {
    expect(coverCall("cover.a", "stop")).toEqual({ domain: "cover", service: "stop_cover", data: { entity_id: "cover.a" } });
    expect(coverPositionCall("cover.a", 104.2)).toEqual({ domain: "cover", service: "set_cover_position", data: { entity_id: "cover.a", position: 100 } });
    expect(switchCall("input_boolean.x", true)).toEqual({ domain: "input_boolean", service: "turn_on", data: { entity_id: "input_boolean.x" } });
    expect(switchCall("fan.x", false).service).toBe("turn_off");
  });

  it("covers land where they were sent", () => {
    const c = st("cover.a", "closed", { current_position: 0, supported_features: 15 });
    const opened = applyDeviceCall(c, "cover", "open_cover", {});
    expect(opened.state).toBe("open");
    expect(opened.attributes.current_position).toBe(100);
    expect(opened.last_changed).not.toBe(c.last_changed);
    const half = applyDeviceCall(opened, "cover", "set_cover_position", { position: 40 });
    expect([half.state, half.attributes.current_position]).toEqual(["open", 40]);
    expect(applyDeviceCall(half, "cover", "stop_cover", {})).toBe(half);
    expect(applyDeviceCall(half, "cover", "close_cover", {}).state).toBe("closed");
    // no position attribute: state only
    expect(applyDeviceCall(st("cover.b", "open"), "cover", "toggle", {}).attributes.current_position).toBeUndefined();
  });

  it("climate: mode, target, fan mode and hvac_action", () => {
    const c = st("climate.a", "off", { hvac_modes: ["off", "cool", "heat"], temperature: 22, hvac_action: "off", fan_mode: "auto" });
    const cool = applyDeviceCall(c, "climate", "set_hvac_mode", { hvac_mode: "cool" });
    expect([cool.state, cool.attributes.hvac_action]).toEqual(["cool", "cooling"]);
    expect(applyDeviceCall(cool, "climate", "set_temperature", { temperature: 21.5 }).attributes.temperature).toBe(21.5);
    expect(applyDeviceCall(cool, "climate", "set_fan_mode", { fan_mode: "low" }).attributes.fan_mode).toBe("low");
    expect(applyDeviceCall(cool, "climate", "turn_off", {}).state).toBe("off");
    expect(applyDeviceCall(c, "climate", "turn_on", {}).state).toBe("cool");
    // no hvac_action reported: none invented
    expect(applyDeviceCall(st("climate.b", "off"), "climate", "set_hvac_mode", { hvac_mode: "heat" }).attributes.hvac_action).toBeUndefined();
  });

  it("switches, input booleans and fans", () => {
    expect(applyDeviceCall(st("switch.a", "off"), "switch", "turn_on", {}).state).toBe("on");
    expect(applyDeviceCall(st("input_boolean.a", "on"), "input_boolean", "toggle", {}).state).toBe("off");
    const f = applyDeviceCall(st("fan.a", "off", { percentage: 0 }), "fan", "turn_on", {});
    expect([f.state, f.attributes.percentage]).toEqual(["on", 100]);
    expect(applyDeviceCall(f, "fan", "set_percentage", { percentage: 0 }).state).toBe("off");
    expect(applyDeviceCall(f, "fan", "oscillate", { oscillating: true }).attributes.oscillating).toBe(true);
    expect(applyDeviceCall(st("switch.a", "unavailable"), "switch", "turn_on", {}).state).toBe("unavailable");
  });
});

describe("the fan's spin", () => {
  it("is a burst: it spins up, slows and stops after being switched on, and coasts down when switched off", () => {
    expect(fanSpeed(true, 0)).toBe(0);
    expect(fanSpeed(true, 1000)).toBeGreaterThan(1);
    expect(fanSpeed(true, FAN_SPIN_MS - 100)).toBeLessThan(0.05);
    expect(fanSpeed(true, FAN_SPIN_MS)).toBe(0);
    expect(fanSpeed(false, 0)).toBeGreaterThan(2);
    expect(fanSpeed(false, FAN_STOP_MS)).toBe(0);
  });
});

describe("taps and texts", () => {
  it("only switches follow tap_action; blinds, doors and climate always open their panel", async () => {
    const { tapActionOfDevice } = await import("../src/devices");
    expect(tapActionOfDevice({ kind: "switch", entity: "switch.a", tap_action: "toggle" }, "panel")).toBe("toggle");
    expect(tapActionOfDevice({ kind: "switch", entity: "fan.a" }, "toggle")).toBe("toggle");
    expect(tapActionOfDevice({ kind: "switch", entity: "fan.a" }, undefined)).toBe("panel");
    expect(tapActionOfDevice({ kind: "cover", entity: "cover.a" }, "toggle")).toBe("panel");
    expect(tapActionOfDevice({ kind: "climate", entity: "climate.a" }, "toggle")).toBe("panel");
  });

  it("deviceState says it in HA's language", async () => {
    const { deviceState } = await import("../src/device-panels");
    const { translator, percent } = await import("../src/i18n");
    const es = translator("es");
    const en = translator("en");
    const pct = (n: number) => percent("es", n);
    const cover = { kind: "cover" as const, entity: "cover.a" };
    expect(deviceState(cover, st("cover.a", "open", { current_position: 60 }), es, pct)).toBe("Abierta · 60 %");
    expect(deviceState(cover, st("cover.a", "closed", { current_position: 0 }), en, pct)).toBe("Closed");
    expect(deviceState(cover, st("cover.a", "closing", { current_position: 30 }), es, pct)).toBe("Cerrando…");
    expect(deviceState({ kind: "opening", entity: "binary_sensor.p" }, st("binary_sensor.p", "on"), es, pct)).toBe("Abierta");
    expect(deviceState({ kind: "climate", entity: "climate.a" }, st("climate.a", "heat", { hvac_action: "idle" }), es, pct)).toBe("Calor · en espera");
    expect(deviceState({ kind: "climate", entity: "climate.a" }, st("climate.a", "eco_mode"), en, pct)).toBe("eco_mode");
    expect(deviceState({ kind: "climate", entity: "climate.a" }, st("climate.a", "cool", { current_temperature: 25.5 }), es, pct, (n) => `${n} °C`)).toBe("Frío · 25.5 °C");
    expect(deviceState({ kind: "switch", entity: "fan.a" }, st("fan.a", "unavailable"), en, pct)).toBe("Offline");
  });
});

describe("style: xmas_tree (a Christmas tree whose lights are the switch)", () => {
  it("resolves on a switch or an input boolean, on the floor or on furniture; plug is the default", () => {
    const d = resolveDevices(
      {
        switches: [
          { entity: "switch.luces_navidad", position: [2, 1, 0], style: "xmas_tree" },
          { entity: "input_boolean.arbolito", furniture: "mesa", style: "xmas_tree" },
          { entity: "switch.cafetera", position: [1, 1, 1], style: "plug" },
        ],
      },
      ROOM,
    );
    expect(d).toEqual([
      { kind: "switch", entity: "switch.luces_navidad", position: [2, 1, 0], look: "xmas_tree" },
      { kind: "switch", entity: "input_boolean.arbolito", furniture: "mesa", look: "xmas_tree" },
      { kind: "switch", entity: "switch.cafetera", position: [1, 1, 1] },
    ]);
  });

  it("takes an optional size: one factor, or a width and a height (narrower than tall)", () => {
    const [a, b] = resolveDevices(
      {
        switches: [
          { entity: "switch.a", position: [2, 1, 0], style: "xmas_tree", size: 0.8 },
          { entity: "switch.b", position: [3, 1, 0], style: "xmas_tree", size: { width: 0.6, height: 0.85 } },
        ],
      },
      ROOM,
    );
    expect(a.size).toEqual({ width: 0.8, height: 0.8 });
    expect(b.size).toEqual({ width: 0.6, height: 0.85 });
    const [plain] = resolveDevices({ switches: [{ entity: "switch.c", position: [2, 1, 0], style: "xmas_tree", size: 1 }] }, ROOM);
    expect(plain.size).toBeUndefined();
  });

  it("rejects a bad size or a size on anything but a tree", () => {
    const err = (item: Record<string, unknown>) => () => resolveDevices({ switches: [{ entity: "switch.a", position: [2, 1, 0], ...item }] }, ROOM);
    expect(err({ style: "xmas_tree", size: 0 })).toThrow("switches[0].size");
    expect(err({ style: "xmas_tree", size: 3 })).toThrow("switches[0].size");
    expect(err({ style: "xmas_tree", size: "big" })).toThrow("switches[0].size");
    expect(err({ style: "xmas_tree", size: { width: 0.5 } })).toThrow("switches[0].size");
    expect(err({ style: "xmas_lights", walls: ["south"], position: undefined, size: 0.8 })).toThrow("only for style: xmas_tree");
    expect(err({ size: 0.8 })).toThrow("only for style: xmas_tree");
  });

  it("shows a pine tree in the menu", () => {
    const [tree] = resolveDevices({ switches: [{ entity: "switch.luces_navidad", position: [2, 1, 0], style: "xmas_tree" }] }, ROOM);
    expect(deviceIcon(tree, { entity_id: "switch.luces_navidad", state: "on", attributes: {} } as HassEntity)).toBe("mdi:pine-tree");
    expect(deviceIcon(tree, { entity_id: "switch.luces_navidad", state: "off", attributes: {} } as HassEntity)).toBe("mdi:pine-tree-variant-outline");
  });

  it("twinkles each bulb on its own phase, never fully dark", () => {
    for (let t = 0; t < 20; t += 0.37)
      for (const p of [0, 0.25, 0.618]) {
        const b = twinkle(t, p);
        expect(b).toBeGreaterThanOrEqual(0.3);
        expect(b).toBeLessThanOrEqual(1);
      }
    // two bulbs differ at the same moment
    expect(twinkle(3, 0)).not.toBeCloseTo(twinkle(3, 0.5), 2);
  });
});

describe("style: xmas_lights (Christmas lights outside the house)", () => {
  const D = (item: Record<string, unknown>) => resolveDevices({ switches: [{ entity: "switch.luces_navidad", style: "xmas_lights", ...item }] }, ROOM);

  it("goes along the walls' eaves, with an optional curtain of stars and a reindeer on the roof", () => {
    expect(D({ walls: ["south", "east"], stars: "east", reindeer: [4.5, 0.3] })).toEqual([
      { kind: "switch", entity: "switch.luces_navidad", look: "xmas_lights", walls: ["south", "east"], stars: "east", reindeer: [4.5, 0.3] },
    ]);
    expect(D({ walls: ["north"] })).toEqual([{ kind: "switch", entity: "switch.luces_navidad", look: "xmas_lights", walls: ["north"] }]);
  });

  it("explains what is wrong", () => {
    expect(() => D({})).toThrow("switches[0].walls must be a list of walls (north, south, east, west)");
    expect(() => D({ walls: ["up"] })).toThrow("walls must be a list of walls");
    expect(() => D({ walls: ["east", "east"] })).toThrow("each wall once");
    expect(() => D({ walls: ["east"], position: [1, 1, 0] })).toThrow("xmas_lights go outside");
    expect(() => D({ walls: ["east"], stars: "roof" })).toThrow("stars must be a wall");
    expect(() => D({ walls: ["east"], reindeer: [1, 1, 2] })).toThrow("reindeer must be [x, y]");
    expect(() => D({ walls: ["east"], reindeer: [40, 1] })).toThrow("reindeer is off the roof");
  });

  it("shows string lights in the menu", () => {
    const [d] = D({ walls: ["east"] });
    expect(deviceIcon(d, { entity_id: "switch.luces_navidad", state: "on", attributes: {} } as HassEntity)).toBe("mdi:string-lights");
    expect(deviceIcon(d, { entity_id: "switch.luces_navidad", state: "off", attributes: {} } as HassEntity)).toBe("mdi:string-lights-off");
  });

  it("hangs the string between hooks: on the hook line at each hook, lowest mid-span", () => {
    const b = stringBulbs(1.2, 0.1, 0.6, 0.05);
    expect(b[0]).toEqual([0, 0]);
    expect(b.at(-1)![0]).toBeCloseTo(1.2);
    const mid = b.find(([u]) => Math.abs(u - 0.3) < 1e-9)!;
    expect(mid[1]).toBeCloseTo(0.05);
    for (const [, dv] of b) expect(dv).toBeGreaterThanOrEqual(0);
  });
});

describe("style: xmas_window (warm white lights along the top of a window, inside)", () => {
  const D = (item: Record<string, unknown>) => resolveDevices({ switches: [{ entity: "switch.luces_ventana", style: "xmas_window", ...item }] }, ROOM);

  it("hangs on a window of the room, named like covers do", () => {
    expect(D({ window: "east" })).toEqual([{ kind: "switch", entity: "switch.luces_ventana", look: "xmas_window", window: { wall: "east", index: 0, type: "window" } }]);
    expect(D({ window: "east:2" })).toEqual([{ kind: "switch", entity: "switch.luces_ventana", look: "xmas_window", window: { wall: "east", index: 2, type: "window" } }]);
  });

  it("explains what is wrong", () => {
    expect(() => D({})).toThrow("switches[0] needs window: <wall> (windows: east, east:2)");
    expect(() => D({ window: "south" })).toThrow("switches[0].window: \"south\" is not a window of the room");
    expect(() => D({ window: "east", position: [1, 1, 0] })).toThrow("xmas_window hangs on a window");
    expect(() => resolveDevices({ switches: [{ entity: "fan.x", style: "xmas_window", window: "east" }] }, ROOM)).toThrow("not a fan");
  });

  it("shows string lights in the menu", () => {
    const [d] = D({ window: "east" });
    expect(deviceIcon(d, { entity_id: "switch.luces_ventana", state: "on", attributes: {} } as HassEntity)).toBe("mdi:string-lights");
    expect(deviceIcon(d, { entity_id: "switch.luces_ventana", state: "off", attributes: {} } as HassEntity)).toBe("mdi:string-lights-off");
  });

  it("is a string along the rod with short icicle strands dangling below it", () => {
    const b = icicleBulbs(2);
    const rod = b.filter(([, dv]) => dv < 0.03);
    const drops = b.filter(([, dv]) => dv >= 0.03);
    expect(rod.length).toBeGreaterThan(10);
    expect(drops.length).toBeGreaterThan(10);
    for (const [u, dv] of b) {
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(2 + 1e-9);
      expect(dv).toBeLessThanOrEqual(0.3);
    }
    // strands of different lengths
    expect(new Set(drops.map(([, dv]) => dv.toFixed(2))).size).toBeGreaterThan(2);
  });

  it("glows warm white", () => {
    const r = (WARM_WHITE >> 16) & 255, g = (WARM_WHITE >> 8) & 255, bl = WARM_WHITE & 255;
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(bl);
    expect(bl).toBeGreaterThan(80);
  });
});
