import { describe, expect, it } from "vitest";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { MP, applyMediaCall, hasRemote, keyToRemote, mediaCall, mediaControls, nowPlaying, powerOnCall, remoteCall, resolveTv } from "../src/tv-media";
import { Simulator, seedOverlay } from "../src/simulation";
import { resolveConfig } from "../src/layout";
import type { HassEntity } from "../src/types";

const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({
  entity_id,
  state,
  attributes,
  last_changed: "2026-11-09T12:00:00Z",
  last_updated: "2026-11-09T12:00:00Z",
});

const SALA_TV = EXAMPLE_HOME.tv;

/** the real LG webOS of the sala: 24381 = no TURN_ON */
const LG = 24381;
const tv = (state: string, attrs: Record<string, unknown> = {}) => ent("media_player.living_room_tv", state, { friendly_name: "tv sala", supported_features: LG, ...attrs });

describe("resolveTv", () => {
  it("omitted means no real TV, even in the example home's room (which has a TV spot); the example home's example has its TV and Music Assistant player", () => {
    expect(resolveTv(undefined)).toBeNull();
    expect(resolveConfig({ type: "x" }).tv).toBeNull();
    expect(resolveConfig({ type: "x", room: EXAMPLE_HOME.room }).tv).toBeNull();
    expect(resolveTv(EXAMPLE_HOME.tv)).toEqual(SALA_TV);
    expect(resolveConfig({ type: "x", ...EXAMPLE_HOME }).tv).toEqual(SALA_TV);
  });
  it("false turns it off; a custom entity has no companions by default", () => {
    expect(resolveTv(false)).toBeNull();
    expect(resolveTv({ entity: "media_player.lg" })).toEqual({ entity: "media_player.lg", media: [] });
  });
  it("power_on must be a script", () => {
    expect(resolveTv({ entity: "media_player.a", power_on: "script.ir_on" })?.power_on).toBe("script.ir_on");
    expect(() => resolveTv({ entity: "media_player.a", power_on: "remote.rm4" })).toThrow(/power_on/);
  });
  it("rejects anything that is not a media_player", () => {
    expect(() => resolveTv({ entity: "light.tv" })).toThrow(/media_player/);
    expect(() => resolveTv({ entity: "media_player.a", media: ["switch.b"] })).toThrow(/media/);
    expect(() => resolveTv("media_player.a")).toThrow();
  });
});

describe("mediaControls", () => {
  it("the LG cannot be turned on from HA (no TURN_ON bit) but can be turned off", () => {
    expect(LG & MP.TURN_ON).toBe(0);
    const off = mediaControls(tv("unavailable"));
    expect(off).toMatchObject({ available: false, on: false, canTurnOn: false, canTurnOff: false, canVolume: false });
    const on = mediaControls(tv("on", { volume_level: 0.12, source_list: ["HDMI 1", "Netflix"], source: "Netflix" }));
    expect(on).toMatchObject({ available: true, on: true, canTurnOff: true, canPlayPause: true, canPrevNext: true, canVolume: true, canMute: true, volume: 12, source: "Netflix" });
    expect(on.sources).toEqual(["HDMI 1", "Netflix"]);
  });
  it("a TV with TURN_ON offers it only while off", () => {
    const f = MP.TURN_ON | MP.TURN_OFF;
    expect(mediaControls(ent("media_player.x", "off", { supported_features: f })).canTurnOn).toBe(true);
    expect(mediaControls(ent("media_player.x", "on", { supported_features: f })).canTurnOn).toBe(false);
  });
  it("no source list without SELECT_SOURCE, and nothing for a missing entity", () => {
    expect(mediaControls(ent("media_player.x", "on", { supported_features: MP.VOLUME_SET, source_list: ["A"] })).sources).toBeNull();
    expect(mediaControls(undefined)).toMatchObject({ available: false, on: false });
  });
});

describe("nowPlaying", () => {
  const cfg = SALA_TV;
  it("is null while the TV is off, standby or unreachable", () => {
    for (const s of ["off", "standby", "unavailable", "unknown"]) expect(nowPlaying({ "media_player.living_room_tv": tv(s) }, cfg)).toBeNull();
    expect(nowPlaying({}, cfg)).toBeNull();
  });
  it("shows the app when nothing more is known", () => {
    const np = nowPlaying({ "media_player.living_room_tv": tv("on", { app_name: "Netflix" }) }, cfg)!;
    expect(np.title).toBe("Netflix");
    expect(np.subtitle).toBe("");
  });
  it("prefers a playing companion's title and artwork; the TV app goes in the subtitle", () => {
    const states = {
      "media_player.living_room_tv": tv("on", { app_name: "Music Assistant" }),
      "media_player.tv_music": ent("media_player.tv_music", "playing", { media_title: "Clocks", media_artist: "Coldplay", entity_picture: "/api/media_player_proxy/media_player.tv_music?token=x" }),
    };
    const np = nowPlaying(states, cfg)!;
    expect(np).toMatchObject({ title: "Clocks", subtitle: "Coldplay · Music Assistant", playing: true });
    expect(np.picture).toMatch(/^\/api\/media_player_proxy\//);
  });
  it("ignores an idle companion and drops absolute picture URLs (they would taint the canvas)", () => {
    const states = {
      "media_player.living_room_tv": tv("playing", { media_title: "Serie", entity_picture: "https://cdn.example/x.jpg" }),
      "media_player.tv_music": ent("media_player.tv_music", "idle", { media_title: "Viejo" }),
    };
    const np = nowPlaying(states, cfg)!;
    expect(np.title).toBe("Serie");
    expect(np.picture).toBeUndefined();
  });
  it("its key changes with what is shown, not with volume", () => {
    const a = nowPlaying({ "media_player.living_room_tv": tv("on", { app_name: "YouTube", volume_level: 0.1 }) }, cfg)!;
    const b = nowPlaying({ "media_player.living_room_tv": tv("on", { app_name: "YouTube", volume_level: 0.5 }) }, cfg)!;
    const c = nowPlaying({ "media_player.living_room_tv": tv("on", { app_name: "Netflix" }) }, cfg)!;
    expect(a.key).toBe(b.key);
    expect(a.key).not.toBe(c.key);
  });
});

describe("mediaCall", () => {
  const e = "media_player.living_room_tv";
  it("maps panel controls to media_player services", () => {
    expect(mediaCall(e, "turn_off")).toEqual({ domain: "media_player", service: "turn_off", data: { entity_id: e } });
    expect(mediaCall(e, "play_pause").service).toBe("media_play_pause");
    expect(mediaCall(e, "next").service).toBe("media_next_track");
    expect(mediaCall(e, "mute", true).data).toEqual({ entity_id: e, is_volume_muted: true });
    expect(mediaCall(e, "source", "HDMI 1").data).toEqual({ entity_id: e, source: "HDMI 1" });
  });
  it("volume is 0..1 in HA and clamped", () => {
    expect(mediaCall(e, "volume", 35).data.volume_level).toBe(0.35);
    expect(mediaCall(e, "volume", 140).data.volume_level).toBe(1);
    expect(mediaCall(e, "volume", -3).data.volume_level).toBe(0);
  });
});

describe("applyMediaCall (SIMULACIÓN)", () => {
  it("power, play/pause, volume, mute and source", () => {
    let t = tv("on", { volume_level: 0.1 });
    t = applyMediaCall(t, "media_play_pause", {});
    expect(t.state).toBe("playing");
    t = applyMediaCall(t, "media_play_pause", {});
    expect(t.state).toBe("paused");
    t = applyMediaCall(t, "volume_set", { volume_level: 0.4 });
    expect(t.attributes.volume_level).toBe(0.4);
    t = applyMediaCall(t, "volume_mute", { is_volume_muted: true });
    expect(t.attributes.is_volume_muted).toBe(true);
    t = applyMediaCall(t, "select_source", { source: "HDMI 2" });
    expect(t.attributes.source).toBe("HDMI 2");
    t = applyMediaCall(t, "turn_off", {});
    expect(t.state).toBe("off");
  });
  it("returns the same object when nothing changes", () => {
    const off = tv("off");
    expect(applyMediaCall(off, "media_play_pause", {})).toBe(off);
    expect(applyMediaCall(off, "turn_off", {})).toBe(off);
    expect(applyMediaCall(off, "unknown_service", {})).toBe(off);
  });
  it("the simulator seeds media players and applies the calls without touching HA", () => {
    const sim = new Simulator(seedOverlay({ "media_player.living_room_tv": tv("on", { volume_level: 0.1 }) }));
    sim.call(mediaCall("media_player.living_room_tv", "volume", 60));
    expect(sim.states["media_player.living_room_tv"].attributes.volume_level).toBe(0.6);
  });
});

describe("powerOnCall", () => {
  const script = ent("script.tv_ir_power_on", "off");
  it("the LG (no TURN_ON) is turned on with the IR script, if that script exists", () => {
    expect(powerOnCall(SALA_TV, { "media_player.living_room_tv": tv("unavailable"), "script.tv_ir_power_on": script })).toEqual({
      domain: "script",
      service: "turn_on",
      data: { entity_id: "script.tv_ir_power_on" },
    });
    expect(powerOnCall(SALA_TV, { "media_player.living_room_tv": tv("unavailable") })).toBeNull();
  });
  it("a TV with TURN_ON uses its own turn_on; nothing while it is already on", () => {
    const f = MP.TURN_ON | MP.TURN_OFF;
    const states = { "media_player.x": ent("media_player.x", "off", { supported_features: f }) };
    expect(powerOnCall({ entity: "media_player.x", media: [] }, states)).toEqual(mediaCall("media_player.x", "turn_on"));
    expect(powerOnCall(SALA_TV, { "media_player.living_room_tv": tv("on"), "script.tv_ir_power_on": script })).toBeNull();
  });
});

describe("remote", () => {
  it("is offered for webOS TVs unless tv.remote says otherwise", () => {
    expect(hasRemote(SALA_TV, "webostv")).toBe(true);
    expect(hasRemote(SALA_TV, "cast")).toBe(false);
    expect(hasRemote(SALA_TV, undefined)).toBe(false);
    expect(hasRemote({ ...SALA_TV, remote: false }, "webostv")).toBe(false);
    expect(hasRemote({ ...SALA_TV, remote: true }, undefined)).toBe(true);
  });
  it("tv.remote must be a boolean", () => {
    expect(resolveTv({ entity: "media_player.a", remote: false })?.remote).toBe(false);
    expect(() => resolveTv({ entity: "media_player.a", remote: "yes" })).toThrow(/remote/);
  });
  it("a key press is webostv.button", () => {
    expect(remoteCall("media_player.living_room_tv", "UP")).toEqual({ domain: "webostv", service: "button", data: { entity_id: "media_player.living_room_tv", button: "UP" } });
  });
  it("keyboard on the D-pad: arrows, Enter/space = OK, Backspace = Atrás; other keys ignored", () => {
    expect(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " ", "Backspace"].map(keyToRemote)).toEqual(["UP", "DOWN", "LEFT", "RIGHT", "ENTER", "ENTER", "BACK"]);
    expect(keyToRemote("Escape")).toBeNull();
    expect(keyToRemote("a")).toBeNull();
  });
});
