import { describe, expect, it } from "vitest";
import { monthDay, resolveSeasonal, seasonFor, seasonShown } from "../src/season";

const at = (iso: string) => new Date(iso);

describe("seasonFor", () => {
  it("knows the holidays, wrapping the year for New Year", () => {
    expect(seasonFor(at("2026-10-31T12:00:00Z"), { timeZone: "UTC" })).toBe("halloween");
    expect(seasonFor(at("2026-10-24T12:00:00Z"), { timeZone: "UTC" })).toBe("halloween");
    expect(seasonFor(at("2026-11-02T12:00:00Z"), { timeZone: "UTC" })).toBeNull();
    expect(seasonFor(at("2026-12-01T12:00:00Z"), { timeZone: "UTC" })).toBe("xmas");
    expect(seasonFor(at("2026-12-24T12:00:00Z"), { timeZone: "UTC" })).toBe("xmas");
    expect(seasonFor(at("2026-12-31T12:00:00Z"), { timeZone: "UTC" })).toBe("newyear");
    expect(seasonFor(at("2027-01-01T12:00:00Z"), { timeZone: "UTC" })).toBe("newyear");
    expect(seasonFor(at("2027-01-02T12:00:00Z"), { timeZone: "UTC" })).toBe("newyear");
    expect(seasonFor(at("2027-01-03T12:00:00Z"), { timeZone: "UTC" })).toBeNull();
  });

  it("Fiestas Patrias only in Chile, before Chile's spring", () => {
    const cl = { country: "CL", latitude: -33.4, timeZone: "America/Santiago" };
    expect(seasonFor(at("2026-09-18T15:00:00Z"), cl)).toBe("fiestas_patrias");
    expect(seasonFor(at("2026-09-18T15:00:00Z"), { country: "ES", latitude: 40, timeZone: "Europe/Madrid" })).toBeNull();
    expect(seasonFor(at("2026-09-18T15:00:00Z"), { country: "AR", latitude: -34, timeZone: "UTC" })).toBeNull();
    expect(seasonFor(at("2026-09-25T15:00:00Z"), cl)).toBe("spring");
  });

  it("spring follows the hemisphere (north without a latitude); today (13 Nov) is an ordinary day", () => {
    expect(seasonFor(at("2026-04-01T12:00:00Z"), { timeZone: "UTC" })).toBe("spring");
    expect(seasonFor(at("2026-04-01T12:00:00Z"), { latitude: -33, timeZone: "UTC" })).toBeNull();
    expect(seasonFor(at("2026-10-01T12:00:00Z"), { latitude: -33, timeZone: "UTC" })).toBe("spring");
    expect(seasonFor(at("2026-10-01T12:00:00Z"), { latitude: 48, timeZone: "UTC" })).toBeNull();
    expect(seasonFor(at("2026-11-13T12:00:00Z"), { country: "CL", latitude: -33.4, timeZone: "America/Santiago" })).toBeNull();
  });

  it("reads the date in Home Assistant's time zone", () => {
    // 31 Dec 23:30 in Santiago is already 1 Jan in UTC: both New Year; 30 Dec 23:30 Santiago is xmas there
    const d = at("2026-12-31T02:30:00Z");
    expect(monthDay(d, "America/Santiago")).toEqual([12, 30]);
    expect(monthDay(d, "UTC")).toEqual([12, 31]);
    expect(seasonFor(d, { timeZone: "America/Santiago" })).toBe("xmas");
    expect(seasonFor(d, { timeZone: "UTC" })).toBe("newyear");
    expect(monthDay(d, "Not/AZone")).toHaveLength(2);
  });
});

describe("resolveSeasonal / seasonShown", () => {
  it("auto by default, false turns it off, a season forces it", () => {
    expect(resolveSeasonal(undefined)).toEqual({ mode: "auto" });
    expect(resolveSeasonal(true)).toEqual({ mode: "auto" });
    expect(resolveSeasonal(false)).toEqual({ mode: "off" });
    expect(resolveSeasonal("xmas")).toEqual({ mode: "force", season: "xmas" });
    expect(() => resolveSeasonal("summer")).toThrow(/seasonal/);
    expect(() => resolveSeasonal(3)).toThrow(/seasonal/);
  });

  it("fun: false or seasonal: false show nothing; forced shows it any day", () => {
    const xmasDay = at("2026-12-20T12:00:00Z");
    expect(seasonShown({ mode: "auto" }, true, xmasDay, { timeZone: "UTC" })).toBe("xmas");
    expect(seasonShown({ mode: "auto" }, false, xmasDay, { timeZone: "UTC" })).toBeNull();
    expect(seasonShown({ mode: "off" }, true, xmasDay, { timeZone: "UTC" })).toBeNull();
    expect(seasonShown({ mode: "force", season: "halloween" }, true, xmasDay)).toBe("halloween");
    expect(seasonShown({ mode: "force", season: "halloween" }, false, xmasDay)).toBeNull();
  });
});
