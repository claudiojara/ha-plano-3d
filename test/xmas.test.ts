import { describe, expect, it } from "vitest";
import { resolveConfig } from "../src/layout";
import { countdown, countdownLive, dayKey, formatClock, giftBoxes, giftLayout, giftsFor, momentFired, MOMENT_FRESH_MS, musicNow, musicPlaying, resolveXmas, giftsDuringMoment, awaitingMoment, FINALE_K, SLEIGH_MS, treeScale, xmasOn } from "../src/xmas";

const at = (iso: string) => new Date(iso);
const CL = "America/Santiago";

describe("resolveXmas", () => {
  it("is off when omitted or false", () => {
    expect(resolveXmas(undefined)).toBeNull();
    expect(resolveXmas(false)).toBeNull();
  });
  it("true follows the date; an object takes a control entity and the music player", () => {
    expect(resolveXmas(true)).toEqual({});
    expect(resolveXmas({ entity: "input_boolean.x", music: "media_player.y" })).toEqual({ entity: "input_boolean.x", music: "media_player.y" });
    expect(resolveXmas({ entity: "switch.x" })).toEqual({ entity: "switch.x" });
  });
  it("rejects bad input", () => {
    expect(() => resolveXmas("yes")).toThrow(/xmas/);
    expect(() => resolveXmas({ entity: "light.x" })).toThrow(/xmas.entity/);
    expect(() => resolveXmas({ music: "light.x" })).toThrow(/xmas.music/);
    expect(() => resolveXmas({ other: 1 })).toThrow(/xmas/);
  });
});

describe("xmasOn", () => {
  const dec8 = at("2026-12-08T15:00:00Z");
  it("with an entity: only its explicit on", () => {
    const cfg = { entity: "input_boolean.n" };
    expect(xmasOn(cfg, { "input_boolean.n": { state: "on" } }, dec8, CL)).toBe(true);
    expect(xmasOn(cfg, { "input_boolean.n": { state: "off" } }, dec8, CL)).toBe(false);
    expect(xmasOn(cfg, {}, dec8, CL)).toBe(false);
  });
  it("without one: 1-30 Dec in HA's time zone (the seasonal window)", () => {
    expect(xmasOn({}, {}, dec8, CL)).toBe(true);
    expect(xmasOn({}, {}, at("2026-12-31T02:30:00Z"), CL)).toBe(true); // still 30 Dec in Santiago
    expect(xmasOn({}, {}, at("2026-12-31T15:00:00Z"), CL)).toBe(false);
    expect(xmasOn({}, {}, at("2026-11-30T15:00:00Z"), CL)).toBe(false);
  });
  it("off without config", () => expect(xmasOn(null, {}, dec8, CL)).toBe(false));
});

describe("countdown", () => {
  it("today (8 Dec) says 17 days, in HA's time zone", () => {
    expect(countdown(at("2026-12-08T15:00:00Z"), CL)).toEqual({ kind: "days", days: 17 });
    // 8 Dec 23:30 in Santiago is 9 Dec in UTC: still 17 there
    expect(countdown(at("2026-12-09T02:30:00Z"), CL)).toEqual({ kind: "days", days: 17 });
    expect(countdown(at("2026-12-09T02:30:00Z"), "UTC")).toEqual({ kind: "days", days: 16 });
  });
  it("one day on the 24th, then mm:ss in its last hour", () => {
    expect(countdown(at("2026-12-24T12:00:00-03:00"), CL)).toEqual({ kind: "days", days: 1 });
    expect(countdown(at("2026-12-24T22:59:59-03:00"), CL)).toEqual({ kind: "days", days: 1 });
    expect(countdown(at("2026-12-24T23:00:00-03:00"), CL)).toEqual({ kind: "clock", seconds: 3600 });
    expect(countdown(at("2026-12-24T23:58:30-03:00"), CL)).toEqual({ kind: "clock", seconds: 90 });
  });
  it("Christmas Day, then nothing until next season", () => {
    expect(countdown(at("2026-12-25T00:00:00-03:00"), CL)).toEqual({ kind: "christmas" });
    expect(countdown(at("2026-12-25T23:59:00-03:00"), CL)).toEqual({ kind: "christmas" });
    expect(countdown(at("2026-12-26T10:00:00-03:00"), CL)).toBeNull();
    expect(countdown(at("2026-11-25T10:00:00-03:00"), CL)).toEqual({ kind: "days", days: 30 });
  });
  it("formats the last hour as mm:ss", () => {
    expect(formatClock(3600)).toBe("60:00");
    expect(formatClock(90)).toBe("01:30");
    expect(formatClock(1)).toBe("00:01");
  });
});

describe("giftsFor", () => {
  it("one more each day up to the 24th, all opened from the 25th", () => {
    expect(giftsFor(at("2026-12-01T12:00:00-03:00"), CL)).toEqual({ count: 1, opened: false });
    expect(giftsFor(at("2026-12-08T12:00:00-03:00"), CL)).toEqual({ count: 8, opened: false });
    expect(giftsFor(at("2026-12-24T23:59:00-03:00"), CL)).toEqual({ count: 24, opened: false });
    expect(giftsFor(at("2026-12-25T00:00:00-03:00"), CL)).toEqual({ count: 24, opened: true });
    expect(giftsFor(at("2026-12-30T12:00:00-03:00"), CL)).toEqual({ count: 24, opened: true });
  });
  it("null out of December (the tree keeps its usual presents)", () => {
    expect(giftsFor(at("2026-11-30T12:00:00-03:00"), CL)).toBeNull();
    expect(giftsFor(at("2027-01-01T12:00:00-03:00"), CL)).toBeNull();
  });
});

describe("giftLayout", () => {
  it("is deterministic, one box per gift, outside the pot and inside the branches", () => {
    const a = giftLayout(24);
    expect(a).toHaveLength(24);
    expect(giftLayout(24)).toEqual(a);
    for (const g of a) {
      const r = Math.hypot(g.x, g.z);
      expect(r).toBeGreaterThan(0.2);
      expect(r).toBeLessThan(0.8);
      expect(g.w).toBeGreaterThan(0.05);
      expect(g.h).toBeGreaterThan(0.04);
    }
  });
  it("a growing pile: the first gifts keep their place", () => {
    expect(giftLayout(8)).toEqual(giftLayout(24).slice(0, 8));
  });
  it("gifts on the floor do not overlap much", () => {
    const g = giftLayout(24).filter((x) => x.y === 0);
    for (let i = 0; i < g.length; i++)
      for (let j = i + 1; j < g.length; j++) expect(Math.hypot(g[i].x - g[j].x, g[i].z - g[j].z)).toBeGreaterThan(0.1);
  });
});

describe("treeScale", () => {
  it("no size: the tree's own scale on every axis, presents unchanged", () => {
    expect(treeScale(undefined, 1)).toEqual({ tree: [1, 1, 1], gifts: [1, 1, 1] });
    expect(treeScale(undefined, 0.32)).toEqual({ tree: [0.32, 0.32, 0.32], gifts: [1, 1, 1] });
  });
  it("a narrow tree: width across, height up; the presents' rings shrink with the width and keep their shape", () => {
    const s = treeScale({ width: 0.6, height: 0.9 }, 1);
    expect(s.tree).toEqual([0.6, 0.9, 0.6]);
    // net scale of the presents = tree x gifts: uniform, by the width
    const net = s.tree.map((v, i) => v * s.gifts[i]);
    for (const v of net) expect(v).toBeCloseTo(0.6, 9);
    // the outer ring (r 0.68) now sits inside the narrower branches' footprint
    const outer = Math.max(...giftLayout(24).map((g) => Math.hypot(g.x, g.z)));
    expect(outer * net[0]).toBeLessThan(0.45);
  });
  it("combines with a tree on furniture", () => {
    const s = treeScale({ width: 0.5, height: 0.5 }, 0.32);
    expect(s.tree[0]).toBeCloseTo(0.16, 9);
    expect(s.tree[1]).toBeCloseTo(0.16, 9);
    expect(s.gifts).toEqual([1, 1, 1]);
  });
});

describe("dayKey", () => {
  it("changes at HA's midnight, not the browser's", () => {
    expect(dayKey(at("2026-12-09T02:30:00Z"), CL)).toBe("2026-12-08");
    expect(dayKey(at("2026-12-09T03:00:00Z"), CL)).toBe("2026-12-09");
  });
});

describe("config", () => {
  it("`xmas` is resolved with the card config", () => {
    expect(resolveConfig({ type: "x", xmas: { entity: "input_boolean.n", music: "media_player.m" } }).xmas).toEqual({ entity: "input_boolean.n", music: "media_player.m" });
    expect(resolveConfig({ type: "x" }).xmas).toBeNull();
  });
});

describe("giftBoxes", () => {
  const spot = { x: 0.3, z: 0.1, y: 0, w: 0.16, h: 0.12, d: 0.14, rot: 0.2, color: 1, ribbon: 2 };
  it("wrapped: paper, two ribbons crossing over it and a lid on top", () => {
    const b = giftBoxes(spot, false);
    expect(b.map((x) => x.kind)).toEqual(["paper", "ribbon", "ribbon", "lid"]);
    const lid = b[3];
    expect(lid.pos[1]).toBeGreaterThan(spot.h);
    expect(lid.pos[0]).toBeCloseTo(spot.x);
  });
  it("opened: no ribbons over the top, the lid on the floor beside it and tissue sticking out", () => {
    const b = giftBoxes(spot, true);
    expect(b.map((x) => x.kind)).toEqual(["paper", "tissue", "lid"]);
    const lid = b[2];
    expect(lid.pos[1]).toBeLessThan(0.03);
    expect(Math.hypot(lid.pos[0] - spot.x, lid.pos[2] - spot.z)).toBeGreaterThan(spot.w / 2);
    expect(b[1].pos[1]).toBeGreaterThan(spot.h);
  });
});

describe("resolveXmas: halos and moment", () => {
  it("takes the lights whose halo pulses with the music and the shared midnight signal", () => {
    expect(resolveXmas({ halos: ["light.a", "light.b"], moment: "input_button.sleigh" })).toEqual({ halos: ["light.a", "light.b"], moment: "input_button.sleigh" });
    expect(resolveXmas({ moment: "input_datetime.sleigh" })).toEqual({ moment: "input_datetime.sleigh" });
  });
  it("takes a timestamp sensor too (a mirrored press: a remote house sees the press time, not the button)", () => {
    expect(resolveXmas({ moment: "sensor.remote_sleigh" })).toEqual({ moment: "sensor.remote_sleigh" });
  });
  it("rejects bad ones", () => {
    expect(() => resolveXmas({ halos: "light.a" })).toThrow(/xmas.halos/);
    expect(() => resolveXmas({ halos: ["switch.a"] })).toThrow(/xmas.halos/);
    expect(() => resolveXmas({ moment: "light.a" })).toThrow(/xmas.moment/);
  });
});

describe("countdownLive", () => {
  it("screen readers hear the chip politely, but not the seconds of the last hour", () => {
    expect(countdownLive({ kind: "days", days: 3 })).toBe("polite");
    expect(countdownLive({ kind: "christmas" })).toBe("polite");
    expect(countdownLive({ kind: "clock", seconds: 59 })).toBe("off");
  });
});

describe("resolveXmas: live_color", () => {
  it("takes a sensor with the live colors of the halo lights", () => {
    expect(resolveXmas({ halos: ["light.a"], live_color: "sensor.ledfx_color" })).toEqual({ halos: ["light.a"], live_color: "sensor.ledfx_color" });
  });
  it("rejects anything but a sensor", () => {
    expect(() => resolveXmas({ live_color: "light.a" })).toThrow(/xmas.live_color/);
    expect(() => resolveXmas({ live_color: ["sensor.a"] })).toThrow(/xmas.live_color/);
  });
});

describe("resolveXmas: live_color_prefix", () => {
  it("takes the prefix a mirrored house puts before the halo lights' object ids", () => {
    expect(resolveXmas({ halos: ["light.remote_a"], live_color: "sensor.live", live_color_prefix: "remote_" })).toEqual({
      halos: ["light.remote_a"],
      live_color: "sensor.live",
      live_color_prefix: "remote_",
    });
  });
  it("rejects anything but a non-empty object-id fragment", () => {
    expect(() => resolveXmas({ live_color_prefix: "" })).toThrow(/xmas.live_color_prefix/);
    expect(() => resolveXmas({ live_color_prefix: "Remote-" })).toThrow(/xmas.live_color_prefix/);
    expect(() => resolveXmas({ live_color_prefix: "light.remote_" })).toThrow(/xmas.live_color_prefix/);
    expect(() => resolveXmas({ live_color_prefix: 3 })).toThrow(/xmas.live_color_prefix/);
  });
});

describe("momentFired", () => {
  it("fires when the signal entity changes to a new value it had not shown", () => {
    expect(momentFired("2026-12-25T03:00:00+00:00", "2026-12-25T03:00:00.5+00:00")).toBe(true);
  });
  it("not on the first sight (a page opened later), nor when it stays, nor towards unavailable/unknown", () => {
    expect(momentFired(undefined, "2026-12-25T03:00:00+00:00")).toBe(false);
    expect(momentFired("a", "a")).toBe(false);
    expect(momentFired("a", "unavailable")).toBe(false);
    expect(momentFired("a", "unknown")).toBe(false);
  });
  it("back from unavailable is not a press either", () => {
    expect(momentFired("unavailable", "2026-12-25T03:00:00+00:00")).toBe(false);
  });
  it("only a fresh press: the button's own time within 90 s of now (a screen waking up later draws nothing)", () => {
    const press = "2026-12-25T03:00:00.123+00:00";
    const at = Date.parse(press);
    expect(momentFired("2026-12-24T20:00:00+00:00", press, at + 2000)).toBe(true);
    expect(momentFired("2026-12-24T20:00:00+00:00", press, at - 30_000)).toBe(true); // the screen's clock runs behind
    expect(momentFired("2026-12-24T20:00:00+00:00", press, at + MOMENT_FRESH_MS + 1)).toBe(false);
    expect(momentFired("2026-12-24T20:00:00+00:00", press, at + 8 * 3600_000)).toBe(false);
    expect(MOMENT_FRESH_MS).toBe(90_000);
  });
  it("a timestamp sensor's state (microseconds, UTC offset) is the press time", () => {
    const press = "2026-12-25T03:00:00.123456+00:00";
    const at = Date.parse("2026-12-25T03:00:00.123Z");
    expect(momentFired("2026-12-24T20:00:00+00:00", press, at + 3000, "2026-12-25T03:10:00+00:00")).toBe(true);
    expect(momentFired("2026-12-24T20:00:00+00:00", press, at + MOMENT_FRESH_MS + 1, "2026-12-25T03:00:01+00:00")).toBe(false);
  });
  it("a value that is not a time (an input_select, a counter) is judged by the entity's last_changed", () => {
    const changed = "2026-12-25T03:00:00+00:00";
    const at = Date.parse(changed);
    expect(momentFired("a", "b", at + 1000, changed)).toBe(true);
    expect(momentFired("a", "b", at + 120_000, changed)).toBe(false);
    expect(momentFired("a", "b", at + 1000)).toBe(false); // nothing to tell how old it is
  });
});


describe("giftsDuringMoment", () => {
  const open = { count: 24, opened: true };
  it("keeps the 25th's presents wrapped until the sleigh's finale, then opens them", () => {
    const at = 1_000_000;
    expect(giftsDuringMoment(open, at, at)).toEqual({ count: 24, opened: false });
    expect(giftsDuringMoment(open, at, at + FINALE_K * SLEIGH_MS - 1)).toEqual({ count: 24, opened: false });
    expect(giftsDuringMoment(open, at, at + FINALE_K * SLEIGH_MS)).toEqual(open);
  });
  it("changes nothing out of the 25th or without a flight", () => {
    const shut = { count: 12, opened: false };
    expect(giftsDuringMoment(shut, 5, 6)).toEqual(shut);
    expect(giftsDuringMoment(null, 5, 6)).toBeNull();
    expect(giftsDuringMoment(open, undefined, 6)).toEqual(open);
    expect(giftsDuringMoment(open, 5, 4)).toEqual(open);
  });
});

describe("awaitingMoment", () => {
  const tz = "America/Santiago";
  it("is true only in the first two minutes of Christmas Day (HA's time zone), while the midnight press is due", () => {
    expect(awaitingMoment(new Date("2026-12-25T03:00:30Z"), tz)).toBe(true); // 00:00:30 in Santiago (UTC-3)
    expect(awaitingMoment(new Date("2026-12-25T03:01:59Z"), tz)).toBe(true);
    expect(awaitingMoment(new Date("2026-12-25T03:02:00Z"), tz)).toBe(false);
    expect(awaitingMoment(new Date("2026-12-25T02:59:59Z"), tz)).toBe(false);
    expect(awaitingMoment(new Date("2026-12-26T03:00:30Z"), tz)).toBe(false);
  });
  it("keeps the presents wrapped while it waits, then the flight decides", () => {
    const open = { count: 24, opened: true };
    expect(giftsDuringMoment(open, undefined, 10, true)).toEqual({ count: 24, opened: false });
    expect(giftsDuringMoment(open, 5, 5 + FINALE_K * SLEIGH_MS, true)).toEqual(open);
  });
});

describe("resolveXmas: music as a binary_sensor", () => {
  it("takes a binary_sensor that is on while the music plays (a mirrored house without media players)", () => {
    expect(resolveXmas({ music: "binary_sensor.christmas_music" })).toEqual({ music: "binary_sensor.christmas_music" });
  });
  it("still rejects other domains", () => {
    expect(() => resolveXmas({ music: "sensor.x" })).toThrow(/xmas.music/);
    expect(() => resolveXmas({ music: "input_boolean.x" })).toThrow(/xmas.music/);
  });
});

describe("musicPlaying", () => {
  it("a media player plays only in playing", () => {
    expect(musicPlaying("media_player.m", { "media_player.m": { state: "playing" } })).toBe(true);
    expect(musicPlaying("media_player.m", { "media_player.m": { state: "paused" } })).toBe(false);
    expect(musicPlaying("media_player.m", { "media_player.m": { state: "on" } })).toBe(false);
  });
  it("a binary_sensor plays while on", () => {
    expect(musicPlaying("binary_sensor.b", { "binary_sensor.b": { state: "on" } })).toBe(true);
    expect(musicPlaying("binary_sensor.b", { "binary_sensor.b": { state: "off" } })).toBe(false);
    expect(musicPlaying("binary_sensor.b", { "binary_sensor.b": { state: "unavailable" } })).toBe(false);
    expect(musicPlaying("binary_sensor.b", { "binary_sensor.b": { state: "playing" } })).toBe(false);
  });
  it("nothing plays without the entity or without music", () => {
    expect(musicPlaying("binary_sensor.b", {})).toBe(false);
    expect(musicPlaying(undefined, { "binary_sensor.b": { state: "on" } })).toBe(false);
  });
});

describe("musicNow", () => {
  const song = { media_title: "Silent Night", media_artist: "A Choir" };
  it("the song of the music entity while it plays, from its media_title / media_artist (any domain)", () => {
    expect(musicNow("media_player.m", { "media_player.m": { state: "playing", attributes: song } })).toEqual({ title: "Silent Night", artist: "A Choir" });
    expect(musicNow("binary_sensor.b", { "binary_sensor.b": { state: "on", attributes: song } })).toEqual({ title: "Silent Night", artist: "A Choir" });
  });
  it("the title alone without an artist", () => {
    expect(musicNow("binary_sensor.b", { "binary_sensor.b": { state: "on", attributes: { media_title: "Silent Night", media_artist: " " } } })).toEqual({ title: "Silent Night" });
  });
  it("null while it does not play, without a title, or without music", () => {
    expect(musicNow("binary_sensor.b", { "binary_sensor.b": { state: "off", attributes: song } })).toBeNull();
    expect(musicNow("binary_sensor.b", { "binary_sensor.b": { state: "on", attributes: { media_title: null } } })).toBeNull();
    expect(musicNow("binary_sensor.b", { "binary_sensor.b": { state: "on" } })).toBeNull();
    expect(musicNow(undefined, {})).toBeNull();
  });
});
