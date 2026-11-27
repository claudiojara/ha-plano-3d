import { describe, expect, it } from "vitest";
import { msToMidnight, windowSunny } from "../src/solar";
import { dayAround, frac, skyOf, skyOver, skySpans, skyVerdict, sunSpans, sunSummary, sunriseSunset, type SkySpan } from "../src/window-sun";
import type { Opening, WallName } from "../src/room";

const W = (u0: number, u1: number): Opening => ({ u0, u1, v0: 0.9, v1: 2.1, fill: "window" });
// a 5 × 4 m room, windows on the east and west walls (plan north = real north), in Santiago
const room = { size: { length: 5, depth: 4, height: 2.6 }, walls: { north: [], south: [], east: [W(1.2, 2.8)], west: [W(1.2, 2.8)] } as Record<WallName, Opening[]> };
const lat = -33.45;
const lon = -70.66;
const TZ = "America/Santiago";
// 2026-11-14 in Santiago (UTC−3 in summer time)
const at = (hhmm: string, d = "14") => Date.parse(`2026-11-${d}T${hhmm}:00-03:00`);
const day = dayAround(at("09:00"), msToMidnight(at("09:00"), TZ));
const MIN = 60_000;

describe("the day and the sun", () => {
  it("today runs from local midnight to midnight", () => {
    expect(day.from).toBe(at("00:00"));
    expect(day.to).toBe(at("00:00", "15"));
    // any moment of the day (milliseconds too) gives the same ends
    const t = at("09:00") + 437;
    expect(dayAround(t, msToMidnight(t, TZ))).toEqual(day);
    const late = at("23:59") + 58_999;
    expect(dayAround(late, msToMidnight(late, TZ))).toEqual(day);
  });

  it("sunrise and sunset in Santiago in mid-November (about 06:35 and 20:30)", () => {
    const { rise, set } = sunriseSunset(day, lat, lon);
    expect(Math.abs(rise! - at("06:35"))).toBeLessThan(20 * MIN);
    expect(Math.abs(set! - at("20:30"))).toBeLessThan(20 * MIN);
  });

  it("an east window gets the morning sun, a west one the afternoon", () => {
    const east = sunSpans(windowSunny(room, "east", 0, 0, lat, lon), day);
    expect(east).toHaveLength(1);
    expect(east[0]!.from).toBeLessThan(at("08:00"));
    expect(east[0]!.to).toBeGreaterThan(at("10:00"));
    expect(east[0]!.to).toBeLessThan(at("14:00"));
    const west = sunSpans(windowSunny(room, "west", 0, 0, lat, lon), day);
    expect(west).toHaveLength(1);
    expect(west[0]!.from).toBeGreaterThan(at("13:00"));
    expect(west[0]!.to).toBeLessThan(at("21:00"));
    // edges to the minute
    expect(east[0]!.from % MIN).toBe(0);
  });

  it("follows the plan's orientation (turned 180°, the east window gets the afternoon)", () => {
    const east = sunSpans(windowSunny(room, "east", 0, 180, lat, lon), day);
    expect(east[0]!.from).toBeGreaterThan(at("12:00"));
  });

  it("a south window in a southern-hemisphere summer: early and late slivers or nothing, never midday", () => {
    const south = { ...room, walls: { ...room.walls, south: [W(1.5, 3.5)] } };
    const spans = sunSpans(windowSunny(south, "south", 0, 0, lat, lon), day);
    for (const s of spans) expect(s.to <= at("11:00") || s.from >= at("15:00")).toBe(true);
  });
});

describe("the sky", () => {
  it("weather conditions in five words; unknown is no data, not clear", () => {
    expect(skyOf("sunny")).toBe("sun");
    expect(skyOf("partlycloudy")).toBe("partly");
    expect(skyOf("fog")).toBe("cloudy");
    expect(skyOf("pouring")).toBe("rainy");
    expect(skyOf("unavailable")).toBe("unknown");
    expect(skyOf(undefined)).toBe("unknown");
  });

  it("history points to stretches, repeats joined, clipped to the range", () => {
    const pts = [
      { t: at("05:00"), s: "cloudy" },
      { t: at("07:00"), s: "sunny" },
      { t: at("08:00"), s: "sunny" },
      { t: at("10:00"), s: "rainy" },
    ];
    expect(skySpans(pts, at("06:00"), at("11:00"))).toEqual([
      { from: at("06:00"), to: at("07:00"), sky: "cloudy" },
      { from: at("07:00"), to: at("10:00"), sky: "sun" },
      { from: at("10:00"), to: at("11:00"), sky: "rainy" },
    ]);
  });

  it("the sky over the sunny hours, and its verdict", () => {
    const skies: SkySpan[] = [
      { from: at("06:00"), to: at("09:00"), sky: "sun" },
      { from: at("09:00"), to: at("12:00"), sky: "cloudy" },
    ];
    const d = skyOver([{ from: at("07:00"), to: at("10:00") }], skies);
    expect(d.sun).toBe(2 * 3600_000);
    expect(d.cloudy).toBe(3600_000);
    expect(skyVerdict(d)).toBe("partly");
    expect(skyVerdict({ sun: 0, partly: 0, cloudy: 1, rainy: 3, unknown: 0 })).toBe("rainy");
    expect(skyVerdict({ sun: 9, partly: 1, cloudy: 0, rainy: 0, unknown: 0 })).toBe("sun");
    // too little history: no verdict (geometry only)
    expect(skyVerdict({ sun: 1, partly: 0, cloudy: 0, rainy: 0, unknown: 9 })).toBeNull();
  });
});

describe("sunSummary", () => {
  const morning = [{ from: at("06:50"), to: at("11:40") }];
  const sunny: SkySpan[] = [{ from: at("00:00"), to: at("15:00"), sky: "sun" }];
  const cloudy: SkySpan[] = [{ from: at("00:00"), to: at("15:00"), sky: "cloudy" }];
  const rainy: SkySpan[] = [{ from: at("00:00"), to: at("15:00"), sky: "rainy" }];

  it("no sun through it today", () => {
    expect(sunSummary([], at("09:00"), sunny)).toEqual([{ key: "none" }]);
  });

  it("all still to come", () => {
    expect(sunSummary(morning, at("05:00"), sunny)).toEqual([{ key: "later", from: at("06:50"), until: at("11:40") }]);
  });

  it("sun in now: since when and until when, by the sky so far", () => {
    expect(sunSummary(morning, at("09:00"), sunny)).toEqual([{ key: "now", from: at("06:50"), until: at("11:40") }]);
    expect(sunSummary(morning, at("09:00"), cloudy)[0]!.key).toBe("now_cloudy");
    expect(sunSummary(morning, at("09:00"), null)[0]!.key).toBe("now_geo");
  });

  it("over for today: it came in, came at times, or the sky blocked it", () => {
    expect(sunSummary(morning, at("15:00"), sunny)).toEqual([{ key: "came", from: at("06:50"), until: at("11:40") }]);
    expect(sunSummary(morning, at("15:00"), cloudy)[0]!.key).toBe("blocked_cloudy");
    expect(sunSummary(morning, at("15:00"), rainy)[0]!.key).toBe("blocked_rainy");
    const mixed: SkySpan[] = [
      { from: at("00:00"), to: at("09:00"), sky: "sun" },
      { from: at("09:00"), to: at("15:00"), sky: "cloudy" },
    ];
    expect(sunSummary(morning, at("15:00"), mixed)[0]!.key).toBe("came_partly");
    expect(sunSummary(morning, at("15:00"), null)[0]!.key).toBe("geo");
  });

  it("two stretches: the first one over, the second still to come", () => {
    const two = [
      { from: at("07:00"), to: at("08:00") },
      { from: at("18:00"), to: at("19:30") },
    ];
    expect(sunSummary(two, at("12:00"), sunny)).toEqual([
      { key: "came", from: at("07:00"), until: at("08:00") },
      { key: "again", from: at("18:00"), until: at("19:30") },
    ]);
  });
});

describe("frac", () => {
  it("places a stretch on the timeline, clipped", () => {
    expect(frac({ from: 5, to: 15 }, 0, 20)).toEqual({ left: 0.25, width: 0.5 });
    expect(frac({ from: -5, to: 5 }, 0, 20)).toEqual({ left: 0, width: 0.25 });
    expect(frac({ from: 25, to: 30 }, 0, 20)).toBeNull();
  });
});
