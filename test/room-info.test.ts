import { describe, expect, it } from "vitest";
import { alertMotion, ALERT_PULSE_MS, isRaining, openingOpen, pulseLevel, rainAlerts, resolveAlerts, resolveRainSensor } from "../src/rain-alert";
import { formatWatts, powerColor, powerLevel, resolvePower, totalWatts, watts } from "../src/power";
import { hasTempReadings, idw, tempGrid, tempKey, tempLegend, tempPixels, tempSources, tempTint, NEUTRAL_C } from "../src/temp-field";
import type { DeviceConfig } from "../src/devices";
import type { HassEntity } from "../src/types";

const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });

describe("rain alert", () => {
  const win: DeviceConfig = { kind: "opening", entity: "binary_sensor.ventana", opening: { type: "window", wall: "east", index: 0 } };
  const door: DeviceConfig = { kind: "opening", entity: "binary_sensor.puerta", opening: { type: "door", wall: "south", index: 0 } };
  const motor: DeviceConfig = { kind: "opening", entity: "cover.velux", opening: { type: "window", wall: "north", index: 0 } };
  const blind: DeviceConfig = { kind: "cover", entity: "cover.persiana", opening: { type: "window", wall: "east", index: 0 } };

  it("validates the options", () => {
    expect(resolveAlerts(undefined)).toBe(true);
    expect(resolveAlerts(false)).toBe(false);
    expect(() => resolveAlerts("no")).toThrow(/alerts/);
    expect(resolveRainSensor(undefined)).toBeNull();
    expect(resolveRainSensor("binary_sensor.lluvia")).toBe("binary_sensor.lluvia");
    expect(() => resolveRainSensor("sensor.lluvia")).toThrow(/rain_sensor/);
  });

  it("rains by the weather's condition, or by the rain sensor when it reports", () => {
    expect(isRaining(ent("weather.home", "rainy"), undefined)).toBe(true);
    expect(isRaining(ent("weather.home", "snowy-rainy"), undefined)).toBe(true);
    expect(isRaining(ent("weather.home", "cloudy"), undefined)).toBe(false);
    expect(isRaining(ent("weather.home", "rainy"), ent("binary_sensor.l", "off"))).toBe(false);
    expect(isRaining(ent("weather.home", "sunny"), ent("binary_sensor.l", "on"))).toBe(true);
    expect(isRaining(ent("weather.home", "pouring"), ent("binary_sensor.l", "unavailable"))).toBe(true);
    expect(isRaining(undefined, undefined)).toBe(false);
  });

  it("knows when an opening is open", () => {
    expect(openingOpen(win, ent(win.entity, "on"))).toBe(true);
    expect(openingOpen(win, ent(win.entity, "off"))).toBe(false);
    expect(openingOpen(win, ent(win.entity, "unavailable"))).toBe(false);
    expect(openingOpen(motor, ent(motor.entity, "open"))).toBe(true);
    expect(openingOpen(motor, ent(motor.entity, "closed", { current_position: 0 }))).toBe(false);
    expect(openingOpen(motor, ent(motor.entity, "stopped", { current_position: 20 }))).toBe(true);
  });

  it("lists the openings open in the rain (not blinds), none when off or dry", () => {
    const states = { [win.entity]: ent(win.entity, "on"), [door.entity]: ent(door.entity, "on"), [blind.entity]: ent(blind.entity, "open"), "weather.home": ent("weather.home", "rainy") };
    const o = { enabled: true, devices: [win, door, blind], states, weather: "weather.home", rainSensor: null };
    expect(rainAlerts(o).map((a) => a.entity)).toEqual([win.entity, door.entity]);
    expect(rainAlerts({ ...o, enabled: false })).toEqual([]);
    expect(rainAlerts({ ...o, states: { ...states, "weather.home": ent("weather.home", "sunny") } })).toEqual([]);
    expect(rainAlerts({ ...o, weather: null })).toEqual([]);
  });

  it("pulses only with motion allowed, and a pulse goes up and back", () => {
    expect(alertMotion({ decorativeMotion: true, reducedMotion: false })).toBe("pulse");
    expect(alertMotion({ decorativeMotion: false, reducedMotion: false })).toBe("steady");
    expect(alertMotion({ decorativeMotion: true, reducedMotion: true })).toBe("steady");
    expect(pulseLevel(0)).toBeCloseTo(0.55);
    expect(pulseLevel(ALERT_PULSE_MS / 2)).toBeCloseTo(1);
    expect(pulseLevel(ALERT_PULSE_MS + 1)).toBeCloseTo(0.55);
  });
});

describe("power", () => {
  it("validates", () => {
    expect(resolvePower(undefined, "lights[0]")).toBeUndefined();
    expect(resolvePower("sensor.luz_power", "lights[0]")).toBe("sensor.luz_power");
    expect(() => resolvePower("switch.x", "lights[0]")).toThrow(/lights\[0\]\.power/);
  });
  it("reads watts in W or kW; unknown is null", () => {
    expect(watts(ent("sensor.p", "45.2", { unit_of_measurement: "W" }))).toBeCloseTo(45.2);
    expect(watts(ent("sensor.p", "1.2", { unit_of_measurement: "kW" }))).toBeCloseTo(1200);
    expect(watts(ent("sensor.p", "12"))).toBe(12);
    expect(watts(ent("sensor.p", "unavailable"))).toBeNull();
    expect(watts(ent("sensor.p", "unknown"))).toBeNull();
    expect(watts(ent("sensor.p", "abc"))).toBeNull();
    expect(watts(undefined)).toBeNull();
  });
  it("formats", () => {
    expect(formatWatts(45.2, "es")).toBe("45 W");
    expect(formatWatts(4.25, "es")).toBe("4,3 W");
    expect(formatWatts(1250, "es")).toBe("1,25 kW");
    expect(formatWatts(1250, "en")).toBe("1.25 kW");
  });
  it("scales the ring by watts, logarithmic, and colours the chip", () => {
    expect(powerLevel(null)).toBe(0);
    expect(powerLevel(0.2)).toBe(0);
    expect(powerLevel(5)).toBeGreaterThan(0.12);
    expect(powerLevel(60)).toBeGreaterThan(powerLevel(5));
    expect(powerLevel(2000)).toBe(1);
    expect(powerLevel(5000)).toBe(1);
    expect(powerColor(0)).toBe("rgb(168, 196, 160)");
    expect(powerColor(1)).toBe("rgb(255, 110, 80)");
  });
  it("totals the known draws", () => {
    expect(totalWatts([10, null, 5])).toBe(15);
    expect(totalWatts([null, null])).toBeNull();
    expect(totalWatts([])).toBeNull();
  });
});

describe("temperature by zone", () => {
  const readings = [
    { name: "Sofá", position: [1, 1, 1] as [number, number, number], entities: ["sensor.t1", "sensor.h1"] },
    { name: "Mesa", position: [5, 3, 1] as [number, number, number], entities: ["sensor.t2"] },
    { name: "Afuera", entities: ["weather.home"] },
    { name: "Sin lugar", entities: ["sensor.t3"] },
  ];
  const states = {
    "sensor.t1": ent("sensor.t1", "19.0", { unit_of_measurement: "°C", device_class: "temperature" }),
    "sensor.h1": ent("sensor.h1", "55", { unit_of_measurement: "%" }),
    "sensor.t2": ent("sensor.t2", "77", { unit_of_measurement: "°F" }),
    "sensor.t3": ent("sensor.t3", "30", { unit_of_measurement: "°C" }),
  };

  it("takes located temperature sensors only, in °C", () => {
    const src = tempSources(readings, states);
    expect(src.map((s) => [s.x, s.y, Math.round(s.c * 10) / 10])).toEqual([
      [1, 1, 19],
      [5, 3, 25],
    ]);
    expect(src[1]!.value).toBe(77);
    expect(tempSources(readings, { ...states, "sensor.t1": ent("sensor.t1", "unavailable", { device_class: "temperature" }) })).toHaveLength(1);
    expect(hasTempReadings(readings)).toBe(true);
    expect(hasTempReadings([readings[2]!, readings[3]!])).toBe(false);
  });

  it("interpolates by inverse distance", () => {
    const pts = [
      { x: 0, y: 0, c: 18, value: 18, unit: "°C" },
      { x: 4, y: 0, c: 24, value: 24, unit: "°C" },
    ];
    expect(idw(pts, 0, 0)).toBe(18);
    expect(idw(pts, 2, 0)).toBeCloseTo(21);
    expect(idw(pts, 1, 0)).toBeLessThan(21);
    expect(idw([], 1, 1)).toBeNaN();
  });

  it("fills a grid (uniform with one sensor) and its pixels", () => {
    const one = tempGrid([{ x: 1, y: 1, c: 23, value: 23, unit: "°C" }], 6, 4, 6, 4);
    expect([...one].every((c) => c === 23)).toBe(true);
    const two = tempGrid(
      [
        { x: 0, y: 2, c: 18, value: 18, unit: "°C" },
        { x: 6, y: 2, c: 24, value: 24, unit: "°C" },
      ],
      6,
      4,
      6,
      4,
    );
    expect(two[0]!).toBeLessThan(two[5]!);
    const px = tempPixels(one, true);
    expect(px.length).toBe(6 * 4 * 4);
    expect(px[3]).toBeGreaterThan(0);
  });

  it("tints cool → neutral → warm, fainter with one sensor", () => {
    const cold = tempTint(15);
    const warm = tempTint(27);
    const mid = tempTint(NEUTRAL_C);
    expect(cold.rgb[2]).toBeGreaterThan(cold.rgb[0]);
    expect(warm.rgb[0]).toBeGreaterThan(warm.rgb[2]);
    expect(mid.a).toBeLessThan(cold.a);
    expect(tempTint(27, true).a).toBeLessThan(warm.a);
  });

  it("keys on rounded values and gives a legend", () => {
    const a = [{ x: 1, y: 1, c: 21.04, value: 21.04, unit: "°C" }];
    const b = [{ x: 1, y: 1, c: 20.96, value: 20.96, unit: "°C" }];
    expect(tempKey(a)).toBe(tempKey(b));
    expect(tempLegend([])).toBeNull();
    const l = tempLegend([...a, { x: 2, y: 2, c: 24, value: 24, unit: "°C" }])!;
    expect(l.min.c).toBeCloseTo(21.04);
    expect(l.max.c).toBe(24);
  });
});

describe("editor keeps power", () => {
  it("editing a light or a device leaves its power sensor", async () => {
    const { updateLight, updateDevice } = await import("../src/editor-model");
    const raw = { lights: [{ entity: "light.a", position: [1, 1, 1], kind: "bulb", power: "sensor.a_power" }], climate: [{ entity: "climate.b", position: [1, 0, 2], power: "sensor.b_power" }] };
    expect((updateLight(raw, 0, { kind: "ufo" }).lights as { power?: string }[])[0]!.power).toBe("sensor.a_power");
    expect((updateDevice(raw, "climate", 0, { name: "Aire" }).climate as { power?: string }[])[0]!.power).toBe("sensor.b_power");
  });
});
