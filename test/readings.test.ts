import { describe, expect, it } from "vitest";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { formatEntity, formatNumber, readingView, resolveReadings } from "../src/readings";
import { resolveConfig } from "../src/layout";
import type { HassEntity } from "../src/types";

const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({
  entity_id,
  state,
  attributes,
  last_changed: "2026-11-09T12:00:00Z",
  last_updated: "2026-11-09T12:00:00Z",
});

const T = "sensor.living_room_temperature";
const H = "sensor.living_room_humidity";

describe("resolveReadings", () => {
  it("omitted means none (the example home's are not filled in); the example home's example has its three readings", () => {
    expect(resolveReadings(undefined)).toEqual([]);
    expect(resolveConfig({ type: "x" }).readings).toEqual([]);
    expect(resolveConfig({ type: "x", room: EXAMPLE_HOME.room }).readings).toEqual([]);
    expect(resolveReadings(EXAMPLE_HOME.readings)).toEqual(EXAMPLE_HOME.readings);
    expect(resolveConfig({ type: "x", ...EXAMPLE_HOME }).readings.map((r) => r.name)).toEqual(["Sala", "Luz ambiente", "Afuera"]);
  });
  it("false means none; `entity` is shorthand for one entity; the name defaults to it", () => {
    expect(resolveReadings(false)).toEqual([]);
    expect(resolveReadings([{ entity: "sensor.co2", position: [1, 1, 1] }])).toEqual([{ name: "sensor.co2", position: [1, 1, 1], entities: ["sensor.co2"] }]);
  });
  it("position is optional since the strip (kept when given)", () => {
    expect(resolveReadings([{ name: "Sala", entity: "sensor.co2" }])).toEqual([{ name: "Sala", entities: ["sensor.co2"] }]);
    expect(resolveConfig({ type: "x", readings: [{ entity: "sensor.co2" }] }).readings).toEqual([{ name: "sensor.co2", entities: ["sensor.co2"] }]);
  });
  it("rejects bad entities and positions", () => {
    expect(() => resolveReadings([{ entities: ["light.x"], position: [1, 1, 1] }])).toThrow(/entities/);
    expect(() => resolveReadings([{ entities: [T], position: [1, 1] }])).toThrow(/position/);
    expect(() => resolveReadings({})).toThrow(/list/);
  });
});

describe("formatEntity", () => {
  it("decimal comma and per-class decimals", () => {
    expect(formatEntity(ent(T, "21.43", { device_class: "temperature", unit_of_measurement: "°C" }))).toBe("21,4 °C");
    expect(formatEntity(ent(H, "55.6", { device_class: "humidity", unit_of_measurement: "%" }))).toBe("56 %");
    expect(formatEntity(ent("sensor.lux", "83", { device_class: "illuminance", unit_of_measurement: "lx" }))).toBe("83 lx");
    expect(formatEntity(ent("sensor.x", "1.25"))).toBe("1,3");
  });
  it("weather: temperature and the condition in Spanish", () => {
    expect(formatEntity(ent("weather.home", "rainy", { temperature: 15.7, temperature_unit: "°C" }))).toBe("15,7 °C · lluvia");
    expect(formatEntity(ent("weather.home", "odd", { temperature: 9 }))).toBe("9,0 °C");
    expect(formatEntity(ent("weather.home", "sunny", {}))).toBeNull();
  });
  it("no value for unavailable, unknown or missing", () => {
    expect(formatEntity(ent(T, "unavailable"))).toBeNull();
    expect(formatEntity(ent(T, "unknown"))).toBeNull();
    expect(formatEntity(undefined)).toBeNull();
  });
  it("never shows -0", () => {
    expect(formatNumber(-0.02, 1)).toBe("0,0");
    expect(formatNumber(-1.5, 0)).toBe("-2");
  });
});

describe("readingView", () => {
  const sala = EXAMPLE_HOME.readings[0];
  it("joins the values", () => {
    const v = readingView(sala, { [T]: ent(T, "21.4", { device_class: "temperature", unit_of_measurement: "°C" }), [H]: ent(H, "55", { device_class: "humidity", unit_of_measurement: "%" }) });
    expect(v).toEqual({ text: "21,4 °C · 55 %", ok: true, missing: false });
  });
  it("a dead sensor shows a dash and is marked stale", () => {
    expect(readingView(sala, { [T]: ent(T, "unavailable"), [H]: ent(H, "unavailable") })).toEqual({ text: "—", ok: false, missing: false });
    expect(readingView(sala, { [T]: ent(T, "20", { unit_of_measurement: "°C" }), [H]: ent(H, "unavailable") })).toMatchObject({ text: "20 °C · —", ok: false });
  });
  it("is hidden (missing) in a Home Assistant without those entities", () => {
    expect(readingView(sala, {}).missing).toBe(true);
  });
});
