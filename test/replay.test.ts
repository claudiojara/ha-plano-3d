import { describe, expect, it } from "vitest";
import { entityAt, indexAt, parseTrack, parseTracks, playNext, PLAY_RATE, ReplayStates, replayRequests, snapTime, sunAt, trackRows } from "../src/replay";
import type { HassEntity } from "../src/types";

const T0 = Date.parse("2026-11-14T00:00:00Z");
const s = (ms: number) => ms / 1000;

describe("replay requests", () => {
  it("asks lights and covers with attributes, the rest without, all changes", () => {
    const [rich, plain] = replayRequests(["light.a", "cover.b", "binary_sensor.c", "media_player.tv", "light.a", "bad id"], T0, T0 + 3600_000);
    expect(rich).toMatchObject({ type: "history/history_during_period", entity_ids: ["light.a", "cover.b"], minimal_response: false, no_attributes: false, significant_changes_only: false });
    expect(plain).toMatchObject({ entity_ids: ["binary_sensor.c", "media_player.tv"], minimal_response: true, no_attributes: true, significant_changes_only: false });
    expect(rich!.start_time).toBe("2026-11-14T00:00:00.000Z");
    expect(replayRequests(["switch.x"], T0, T0 + 1)).toHaveLength(1);
    expect(replayRequests([], T0, T0 + 1)).toHaveLength(0);
  });
});

describe("tracks", () => {
  it("packs a light's rows: kept attributes only, carried forward, unchanged rows dropped", () => {
    const resp = {
      "light.a": [
        { s: "on", a: { brightness: 100, rgb_color: [255, 0, 0], color_mode: "rgb", friendly_name: "A", supported_color_modes: ["rgb"] }, lu: s(T0) },
        { s: "on", a: { brightness: 200, rgb_color: [255, 0, 0], color_mode: "rgb", friendly_name: "A" }, lu: s(T0 + 60_000) },
        { s: "on", a: { brightness: 200, rgb_color: [255, 0, 0], color_mode: "rgb", friendly_name: "A renamed" }, lu: s(T0 + 90_000) },
        { s: "off", lu: s(T0 + 120_000), lc: s(T0 + 120_000) },
      ],
    };
    const tr = parseTrack(resp, "light.a");
    expect(tr.s).toEqual(["on", "on", "off"]);
    expect(tr.t).toEqual([T0, T0 + 60_000, T0 + 120_000]);
    expect(tr.a[0]).toEqual({ brightness: 100, rgb_color: [255, 0, 0], color_mode: "rgb" });
    expect(tr.a[2]).toEqual({ brightness: 200, rgb_color: [255, 0, 0], color_mode: "rgb" });
  });

  it("reads long rows and plain entities without attributes", () => {
    const resp = {
      "binary_sensor.v": [
        { state: "off", last_updated: new Date(T0).toISOString() },
        { state: "on", last_updated: new Date(T0 + 5000).toISOString() },
        { state: "on", last_updated: new Date(T0 + 6000).toISOString() },
      ],
    };
    const tr = parseTrack(resp, "binary_sensor.v");
    expect(tr.s).toEqual(["off", "on"]);
    expect(tr.a).toEqual([null, null]);
    expect(parseTrack({}, "binary_sensor.v").t).toEqual([]);
    expect(parseTrack(null, "x.y").t).toEqual([]);
  });

  it("merges both answers and counts rows", () => {
    const tracks = parseTracks([{ "light.a": [{ s: "on", a: { brightness: 3 }, lu: s(T0) }] }, { "switch.b": [{ s: "off", lu: s(T0) }] }], ["light.a", "switch.b", "switch.none"]);
    expect(Object.keys(tracks)).toEqual(["light.a", "switch.b"]);
    expect(trackRows(tracks)).toBe(2);
  });

  it("finds the row in force at a time", () => {
    const tr = { t: [10, 20, 30], s: ["a", "b", "c"], a: [null, null, null] };
    expect(indexAt(tr, 5)).toBe(0);
    expect(indexAt(tr, 10)).toBe(0);
    expect(indexAt(tr, 25)).toBe(1);
    expect(indexAt(tr, 30)).toBe(2);
    expect(indexAt(tr, 99)).toBe(2);
    expect(indexAt({ t: [], s: [], a: [] }, 5)).toBe(-1);
  });
});

describe("replayed states", () => {
  const live: HassEntity = { entity_id: "light.a", state: "on", attributes: { friendly_name: "A", brightness: 255, rgb_color: [0, 0, 255], supported_color_modes: ["rgb"] }, last_changed: "", last_updated: "" };
  const tr = { t: [T0, T0 + 60_000], s: ["on", "off"], a: [{ brightness: 50, rgb_color: [255, 0, 0] }, {}] };

  it("keeps the live entity's other attributes and replaces the drawn ones", () => {
    const e = entityAt("light.a", tr, 0, live);
    expect(e.state).toBe("on");
    expect(e.attributes).toEqual({ friendly_name: "A", supported_color_modes: ["rgb"], brightness: 50, rgb_color: [255, 0, 0] });
    const off = entityAt("light.a", tr, 1, live);
    expect(off.state).toBe("off");
    expect(off.attributes.brightness).toBeUndefined();
    expect(off.last_changed).toBe(new Date(T0 + 60_000).toISOString());
  });

  it("reuses the same object while nothing changes", () => {
    const rs = new ReplayStates({ "light.a": tr }, T0, T0 + 3600_000);
    const a = rs.at(T0 + 1000, { "light.a": live });
    const b = rs.at(T0 + 2000, { "light.a": { ...live, state: "off" } });
    expect(b["light.a"]).toBe(a["light.a"]);
    const c = rs.at(T0 + 61_000, { "light.a": live });
    expect(c["light.a"]).not.toBe(a["light.a"]);
    expect(c["light.a"]!.state).toBe("off");
  });

  it("computes the sun for a time", () => {
    // Santiago, 14 Nov: around 13:00 local (16:00 UTC) the sun is high, at 04:00 UTC it is night
    const noon = sunAt(Date.parse("2026-11-14T16:00:00Z"), -33.45, -70.67);
    expect(noon.state).toBe("above_horizon");
    expect(noon.attributes.elevation).toBeGreaterThan(60);
    const night = sunAt(Date.parse("2026-11-14T04:00:00Z"), -33.45, -70.67, { entity_id: "sun.sun", state: "x", attributes: { next_rising: "r" }, last_changed: "", last_updated: "" });
    expect(night.state).toBe("below_horizon");
    expect(night.attributes.next_rising).toBe("r");
  });
});

describe("timeline", () => {
  it("snaps to the slider's grid within the range", () => {
    const end = T0 + 24 * 3600_000;
    expect(snapTime(T0 + 7 * 60_000, T0, end)).toBe(T0 + 5 * 60_000);
    expect(snapTime(T0 - 1, T0, end)).toBe(T0);
    expect(snapTime(end + 5, T0, end)).toBe(end);
  });
  it("plays an hour every two seconds and stops at the end", () => {
    expect(PLAY_RATE).toBe(1800);
    expect(playNext(T0, 2000, T0 + 10 * 3600_000)).toEqual({ t: T0 + 3600_000, done: false });
    expect(playNext(T0, 2000, T0 + 1000)).toEqual({ t: T0 + 1000, done: true });
  });
});
