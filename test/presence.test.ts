import { describe, expect, it } from "vitest";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { isFaint, resolvePresence, sinceTime, zoneHighlighted, zoneLabel, zoneStatus, floorZones } from "../src/presence";
import type { HassEntity } from "../src/types";

const PRESENCE = EXAMPLE_HOME.presence;

const st = (entity_id: string, state: string): HassEntity => ({ entity_id, state, attributes: {}, last_changed: "", last_updated: "" });

describe("resolvePresence", () => {
  it("omitted means no sensors (the example home's FP2 is not filled in)", () => {
    expect(resolvePresence(undefined)).toEqual([]);
  });
  it("the example home's example resolves to the Aqara FP2 with its six named zones", () => {
    const p = resolvePresence(EXAMPLE_HOME.presence);
    expect(p).toEqual(PRESENCE);
    expect(p[0].zones.map((z) => z.entity.slice(-1))).toEqual(["1", "2", "3", "4", "6", "8"]);
  });
  it("accepts an empty list to hide sensors", () => {
    expect(resolvePresence([])).toEqual([]);
  });
  it("every zone needs its own area, even a the example home zone; custom ones are validated", () => {
    const e = PRESENCE[0].zones[2].entity;
    expect(() => resolvePresence([{ name: "FP2", position: [6, 3.6, 1.9], zones: [{ entity: e } as never] }])).toThrow(/needs an area/);
    const p = resolvePresence([{ name: "FP2", position: [6, 3.6, 1.9], zones: [{ entity: e, area: PRESENCE[0].zones[2].area }] }]);
    expect(p[0].zones[0].area).toEqual(PRESENCE[0].zones[2].area);
    expect(() => resolvePresence([{ name: "x", position: [1, 1, 1], zones: [{ entity: "binary_sensor.new" } as never] }])).toThrow(/area/);
    expect(() => resolvePresence([{ name: "x", position: [1, 1, 1], zones: [{ entity: "light.x", area: [0, 1, 0, 1] }] }])).toThrow(/binary_sensor/);
    expect(() => resolvePresence([{ name: "x", zones: [] } as any])).toThrow(/position/);
  });
});

describe("zoneStatus", () => {
  it("maps on/off/unavailable to occupied/clear/unavailable", () => {
    const zones = PRESENCE[0].zones;
    const states = { [zones[0].entity]: st(zones[0].entity, "on"), [zones[1].entity]: st(zones[1].entity, "off") };
    expect(zoneStatus(zones[0], states)).toBe("occupied");
    expect(zoneStatus(zones[1], states)).toBe("clear");
    expect(zoneStatus(zones[2], states)).toBe("unavailable");
  });
});

describe("zoneHighlighted", () => {
  it("highlights a zone only when its state is exactly on", () => {
    expect(zoneHighlighted("on")).toBe(true);
    for (const s of ["off", "unavailable", "unknown", "", undefined, "On", "detected"]) expect(zoneHighlighted(s as any)).toBe(false);
  });
});

describe("zone labels and areas", () => {
  it("strips the 'Presencia' prefix and capitalises", () => {
    expect(zoneLabel("Presencia Sillón")).toBe("Sillón");
    expect(zoneLabel("Presencia tv")).toBe("Tv");
    expect(zoneLabel("Escritorio")).toBe("Escritorio");
  });
  it("draws the whole-room Salón zone faint and the furniture zones normal", () => {
    const [salon, puerta, sillon, mesa, ludoteca, tv] = PRESENCE[0].zones;
    expect(isFaint(salon)).toBe(true);
    for (const z of [puerta, sillon, mesa, ludoteca, tv]) expect(isFaint(z)).toBe(false);
  });
  it("zone areas wrap their furniture (sofa, dining table + chairs, TV front)", () => {
    const z = PRESENCE[0].zones;
    const inside = (a: number[], [x0, x1, y0, y1]: number[]) => a[0] >= x0 && a[1] <= x1 && a[2] >= y0 && a[3] <= y1;
    expect(inside([1.95, 3.75, 2.6, 3.5], z[2].area)).toBe(true); // sofa
    expect(inside([4.78, 6.62, 0.92, 3.08], z[3].area)).toBe(true); // table + chairs
    expect(z[5].area[2]).toBeGreaterThanOrEqual(0.45); // in front of the TV cabinet
  });
});

describe("sinceLabel", () => {
  it("formats last_changed as hh:mm in America/Santiago", () => {
    // 2026-10-29 23:07 UTC = 20:07 in Santiago (UTC-3, summer time)
    expect(sinceTime("2026-10-29T23:07:07.611191+00:00", "es-CL", "America/Santiago")).toBe("20:07");
    expect(sinceTime("2026-10-29T23:07:07.611191+00:00", "en", "UTC")).toBe("23:07");
    expect(sinceTime("")).toBe("");
  });
});

describe("floorZones (general zone vs. its subzones)", () => {
  const [fp2] = PRESENCE;
  const z = (n: number) => `binary_sensor.living_room_presence_zone_${n}`;
  const st = (on: number[]) =>
    Object.fromEntries(fp2.zones.map((x) => [x.entity, { entity_id: x.entity, state: on.some((n) => z(n) === x.entity) ? "on" : "off", attributes: {}, last_changed: "", last_updated: "" }]));
  it("someone at the table: Mesa lights up, the whole-room Salón does not (it would cover the sofa)", () => {
    expect([...floorZones(fp2, st([1, 4]))]).toEqual([z(4)]);
  });
  it("Salón alone means someone in the room outside any named zone", () => {
    expect([...floorZones(fp2, st([1]))]).toEqual([z(1)]);
  });
  it("any occupied subzone hides the general highlight; subzones themselves are unaffected", () => {
    expect([...floorZones(fp2, st([1, 3, 8]))].sort()).toEqual([z(3), z(8)].sort());
    expect([...floorZones(fp2, st([]))]).toEqual([]);
  });
});
