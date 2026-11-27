import { describe, expect, it } from "vitest";
import { msToMidnight, solarPosition, windowSunToday } from "../src/solar";
import type { Opening, WallName } from "../src/room";

/** The highest the sun gets on that UTC day, and where it is then (scanning every minute). */
function noon(day: string, lat: number, lon: number) {
  const t0 = Date.parse(`${day}T00:00:00Z`);
  let best = { t: t0, elevation: -90, azimuth: 0 };
  for (let t = t0; t < t0 + 86400_000; t += 60_000) {
    const p = solarPosition(t, lat, lon);
    if (p.elevation > best.elevation) best = { t, ...p };
  }
  return best;
}

describe("solarPosition (NOAA approximation)", () => {
  it("at solar noon the elevation is 90 − |latitude − declination|", () => {
    // solstices: declination ±23.44°
    expect(noon("2026-06-21", 40, -3.7).elevation).toBeCloseTo(90 - (40 - 23.44), 0);
    expect(noon("2026-12-21", -33.45, -70.67).elevation).toBeCloseTo(90 - Math.abs(-33.45 + 23.44), 0);
    expect(noon("2026-12-21", 51.5, 0).elevation).toBeCloseTo(90 - (51.5 + 23.44), 0);
    // an equinox at the equator: nearly overhead
    expect(noon("2026-03-20", 0, 0).elevation).toBeGreaterThan(89);
  });

  it("at solar noon the sun is due south in the north and due north in the south (outside the tropics)", () => {
    const az = (a: number) => Math.min(a, 360 - a); // distance from north
    expect(Math.abs(noon("2026-06-21", 40, -3.7).azimuth - 180)).toBeLessThan(1);
    expect(az(noon("2026-06-21", -33.45, -70.67).azimuth)).toBeLessThan(1);
    expect(az(noon("2026-12-21", -45, 170).azimuth)).toBeLessThan(1);
  });

  it("solar noon falls near 12:00 local mean time (longitude / 15 h from UTC, ± the equation of time)", () => {
    const t = noon("2026-11-14", -33.45, -70.67).t;
    const expected = Date.parse("2026-11-14T12:00:00Z") + (70.67 / 15) * 3600_000;
    // mid-November the sun is ~15 minutes early
    expect((expected - t) / 60_000).toBeGreaterThan(10);
    expect((expected - t) / 60_000).toBeLessThan(20);
  });

  it("rises in the east and sets in the west; below the horizon at night", () => {
    // equinox at the equator: sunrise ~06:00, sunset ~18:00 UTC at lon 0
    const morning = solarPosition(Date.parse("2026-03-20T07:00:00Z"), 0, 0);
    const evening = solarPosition(Date.parse("2026-03-20T17:00:00Z"), 0, 0);
    expect(morning.elevation).toBeGreaterThan(10);
    expect(Math.abs(morning.azimuth - 90)).toBeLessThan(3);
    expect(Math.abs(evening.azimuth - 270)).toBeLessThan(3);
    expect(solarPosition(Date.parse("2026-03-20T00:00:00Z"), 0, 0).elevation).toBeLessThan(-60);
  });
});

describe("msToMidnight", () => {
  it("counts to the next midnight in the given time zone", () => {
    const t = Date.parse("2026-11-14T13:30:00Z");
    expect(msToMidnight(t, "UTC")).toBe(10.5 * 3600_000);
    // Santiago is UTC−3 in November: 10:30 there
    expect(msToMidnight(t, "America/Santiago")).toBe(13.5 * 3600_000);
    expect(msToMidnight(t, "Not/AZone")).toBeGreaterThan(0);
  });
});

describe("windowSunToday", () => {
  const W = (u0: number, u1: number): Opening => ({ u0, u1, v0: 0.9, v1: 2.1, fill: "window" });
  // a 5 × 4 m room with a window on the east wall and one on the west wall (plan north = real north)
  const room = { size: { length: 5, depth: 4, height: 2.6 }, walls: { north: [], south: [], east: [W(1.2, 2.8)], west: [W(1.2, 2.8)] } as Record<WallName, Opening[]> };
  const lat = -33.45;
  const lon = -70.67;
  // 2026-11-14 in Santiago (UTC−3)
  const at = (hhmm: string) => Date.parse(`2026-11-14T${hhmm}:00-03:00`);
  const end = at("23:59");

  it("an east window has sun in the morning, until some time before noon", () => {
    const r = windowSunToday(room, "east", 0, 0, lat, lon, at("08:00"), end);
    expect(r.kind).toBe("now");
    const until = r.kind === "now" ? r.until : 0;
    expect(until).toBeGreaterThan(at("10:00"));
    expect(until).toBeLessThan(at("14:00"));
  });

  it("in the afternoon an east window has no more sun today, and a west one gets it later", () => {
    expect(windowSunToday(room, "east", 0, 0, lat, lon, at("16:00"), end).kind).toBe("none");
    const west = windowSunToday(room, "west", 0, 0, lat, lon, at("09:00"), end);
    expect(west.kind).toBe("later");
    if (west.kind === "later") {
      expect(west.from).toBeGreaterThan(at("12:00"));
      expect(west.until).toBeGreaterThan(west.from);
      expect(west.until).toBeLessThan(at("21:30"));
    }
  });

  it("says nothing at night, and follows the plan's orientation", () => {
    expect(windowSunToday(room, "east", 0, 0, lat, lon, at("23:00"), end).kind).toBe("night");
    // turned 180°: the plan's east wall really faces west, so no morning sun
    expect(windowSunToday(room, "east", 0, 180, lat, lon, at("08:00"), end).kind).toBe("later");
  });
});
