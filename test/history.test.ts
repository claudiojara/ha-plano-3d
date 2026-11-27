import { describe, expect, it, vi } from "vitest";
import { HistoryCache, historyRequest, lastOpened, numericSeries, openSegments, parseHistory, sparkline } from "../src/history";

const H = 3600_000;
const T0 = Date.parse("2026-11-13T12:00:00Z");
const T1 = T0 + 24 * H;

describe("historyRequest", () => {
  it("asks for the minimal history without attributes over the period", () => {
    expect(historyRequest(["sensor.t"], T0, T1)).toEqual({
      type: "history/history_during_period",
      start_time: "2026-11-13T12:00:00.000Z",
      end_time: "2026-11-14T12:00:00.000Z",
      entity_ids: ["sensor.t"],
      minimal_response: true,
      no_attributes: true,
      significant_changes_only: true,
    });
  });
});

describe("parseHistory", () => {
  it("reads HA's compressed rows (epoch seconds; lc wins over lu)", () => {
    const resp = { "sensor.t": [{ s: "20.5", a: {}, lu: T0 / 1000 }, { s: "21", lu: (T0 + H) / 1000 }, { s: "21.5", lu: (T0 + 3 * H) / 1000, lc: (T0 + 2 * H) / 1000 }] };
    expect(parseHistory(resp, "sensor.t")).toEqual([
      { t: T0, s: "20.5" },
      { t: T0 + H, s: "21" },
      { t: T0 + 2 * H, s: "21.5" },
    ]);
  });

  it("reads the long rows too, sorts them, and skips what it cannot read", () => {
    const resp = {
      "binary_sensor.door": [
        { state: "off", last_changed: new Date(T0 + H).toISOString() },
        { state: "on", last_changed: new Date(T0).toISOString(), last_updated: "x" },
        { state: 3, last_changed: new Date(T0).toISOString() },
        { s: "on" },
        null,
      ],
    };
    expect(parseHistory(resp, "binary_sensor.door")).toEqual([
      { t: T0, s: "on" },
      { t: T0 + H, s: "off" },
    ]);
    expect(parseHistory(resp, "sensor.none")).toEqual([]);
    expect(parseHistory(null, "x")).toEqual([]);
    expect(parseHistory([], "x")).toEqual([]);
  });
});

describe("the chart", () => {
  it("keeps numbers only (unavailable is a gap, not a zero)", () => {
    expect(numericSeries([{ t: 1, s: "20" }, { t: 2, s: "unavailable" }, { t: 3, s: "" }, { t: 4, s: "21.5" }])).toEqual([
      { t: 1, v: 20 },
      { t: 4, v: 21.5 },
    ]);
  });

  it("draws the values across the box, the last one running on to now", () => {
    const sp = sparkline([{ t: T0, v: 10 }, { t: T0 + 12 * H, v: 20 }], T0, T1, 100, 40, 4)!;
    expect(sp.min).toBe(10);
    expect(sp.max).toBe(20);
    expect(sp.line).toBe("M0.0,36.0L50.0,4.0L100.0,4.0");
    expect(sp.area).toBe("M0.0,40L0.0,36.0L50.0,4.0L100.0,4.0L100.0,40Z");
  });

  it("a flat series sits in the middle; nothing to draw is null", () => {
    expect(sparkline([{ t: T0, v: 5 }], T0, T1, 100, 40)!.line).toBe("M0.0,20.0L100.0,20.0");
    expect(sparkline([], T0, T1, 100, 40)).toBeNull();
    expect(sparkline([{ t: T0, v: 5 }], T1, T0, 100, 40)).toBeNull();
  });
});

describe("doors and windows", () => {
  const pts = [
    { t: T0 - H, s: "off" },
    { t: T0 + 6 * H, s: "on" },
    { t: T0 + 6.5 * H, s: "off" },
    { t: T0 + 18 * H, s: "on" },
    { t: T0 + 18 * H + 60_000, s: "on" },
    { t: T0 + 19 * H, s: "off" },
  ];

  it("splits the day into open and closed stretches", () => {
    const seg = openSegments(pts, T0, T1);
    expect(seg[0]).toEqual({ from: 0, to: 0.25, open: false });
    expect(seg[1]).toEqual({ from: 0.25, to: 6.5 / 24, open: true });
    expect(seg.at(-1)).toEqual({ from: 19 / 24, to: 1, open: false });
    // 18:00 and 18:01 both say "on": one stretch
    expect(seg.filter((s) => s.open)).toEqual([
      { from: 0.25, to: 6.5 / 24, open: true },
      { from: 18 / 24, to: 19 / 24, open: true },
    ]);
  });

  it("knows when it was last opened (the start of its last open stretch), or null", () => {
    expect(lastOpened(pts)).toBe(T0 + 18 * H);
    expect(lastOpened([{ t: T0, s: "off" }])).toBeNull();
    expect(lastOpened([])).toBeNull();
  });
});

describe("HistoryCache", () => {
  it("asks once, keeps the answer for a few minutes and says when it arrived", async () => {
    const callWS = vi.fn(async (_msg: Record<string, unknown>) => ({ "sensor.t": [{ s: "20", lu: T0 / 1000 }] }) as never);
    const done = vi.fn();
    const cache = new HistoryCache(done);
    expect(cache.get({ callWS }, ["sensor.t"], T1)).toEqual({ status: "loading" });
    expect(cache.get({ callWS }, ["sensor.t"], T1)).toEqual({ status: "loading" });
    await vi.waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    const st = cache.get({ callWS }, ["sensor.t"], T1);
    expect(st.status).toBe("ok");
    expect(st.status === "ok" && st.points["sensor.t"]).toEqual([{ t: T0, s: "20" }]);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS.mock.calls[0]![0]).toMatchObject({ type: "history/history_during_period", entity_ids: ["sensor.t"] });
  });

  it("a stale answer stays shown while it is read again", async () => {
    let n = 0;
    const callWS = vi.fn(async (_msg: Record<string, unknown>) => ({ "sensor.t": [{ s: String(++n), lu: T0 / 1000 }] }) as never);
    const done = vi.fn();
    const cache = new HistoryCache(done);
    cache.get({ callWS }, ["sensor.t"], T1);
    await vi.waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    const later = Date.now() + 6 * 60_000;
    const st = cache.get({ callWS }, ["sensor.t"], later);
    expect(st.status === "ok" && st.points["sensor.t"]![0]!.s).toBe("1");
    await vi.waitFor(() => expect(done).toHaveBeenCalledTimes(2));
    const fresh = cache.get({ callWS }, ["sensor.t"], Date.now());
    expect(fresh.status === "ok" && fresh.points["sensor.t"]![0]!.s).toBe("2");
    expect(callWS).toHaveBeenCalledTimes(2);
  });

  it("a failed read (or no WebSocket at all) is an error, not an endless wait", async () => {
    const done = vi.fn();
    const cache = new HistoryCache(done);
    expect(cache.get(undefined, ["sensor.t"], T1)).toEqual({ status: "error" });
    const callWS = vi.fn(async (_msg: Record<string, unknown>): Promise<never> => {
      throw new Error("unknown command");
    });
    cache.get({ callWS }, ["sensor.h"], T1);
    await vi.waitFor(() => expect(done).toHaveBeenCalled());
    expect(cache.get({ callWS }, ["sensor.h"], Date.now()).status).toBe("error");
  });
});
