import { describe, expect, it } from "vitest";
import { resolveConfig } from "../src/layout";
import { nowPlaying, quickActive, quickFits, quickTap, quickTarget, quickVisible, resolveQuickActions } from "../src/quick-actions";
import type { HassEntity } from "../src/types";

const st = (state: string): HassEntity => ({ entity_id: "x", state, attributes: {} }) as HassEntity;

const MUSIC = {
  name: "Música navideña",
  icon: "mdi:music",
  service: "script.turn_on",
  target: { entity_id: "script.musica" },
  stop_with: "script.musica_detener",
  stop_name: "Detener música",
  active: "media_player.sala",
};
const SCENE = { name: "Clásica", icon: "mdi:pine-tree", service: "scene.turn_on", target: { entity_id: "scene.clasica" }, data: { transition: 3 } };
const LOOP = { name: "Rojo y verde", service: "script.turn_on", target: { entity_id: "script.rojo_verde" } };

describe("resolveQuickActions", () => {
  it("is null when omitted, false or empty", () => {
    expect(resolveQuickActions(undefined)).toBeNull();
    expect(resolveQuickActions(false)).toBeNull();
    expect(resolveQuickActions({ items: [] })).toBeNull();
    expect(resolveQuickActions([])).toBeNull();
  });

  it("takes a titled map with items", () => {
    const q = resolveQuickActions({ title: "Navidad", icon: "mdi:pine-tree", items: [SCENE, MUSIC] })!;
    expect(q.title).toBe("Navidad");
    expect(q.icon).toBe("mdi:pine-tree");
    expect(q.items.map((i) => i.name)).toEqual(["Clásica", "Música navideña"]);
    expect(q.items[0]).toMatchObject({ kind: "service", service: "scene.turn_on", target: { entity_id: "scene.clasica" }, data: { transition: 3 } });
    expect(q.items[1]).toMatchObject({ stopWith: "script.musica_detener", stopName: "Detener música", active: "media_player.sala" });
  });

  it("takes a bare list of items (no title)", () => {
    const q = resolveQuickActions([LOOP])!;
    expect(q.title).toBeUndefined();
    expect(q.items).toHaveLength(1);
    expect(q.items[0].service).toBe("script.turn_on");
  });

  it("validates the items like the Escenas actions, naming quick_actions in the error", () => {
    expect(() => resolveQuickActions({ items: [{ name: "x", service: "light.turn_on", target: { entity_id: "light.a" } }] })).toThrow(/quick_actions\.items\[0\]\.service/);
    expect(() => resolveQuickActions({ items: [{ service: "scene.turn_on", target: { entity_id: "scene.a" } }] })).toThrow(/quick_actions\.items\[0\] needs a name/);
    expect(() => resolveQuickActions({ items: [SCENE, { ...LOOP, target: { entity_id: "scene.a" } }] })).toThrow(/quick_actions\.items\[1\]/);
  });

  it("rejects view effects, panels, bad active/stop_name and bad shapes", () => {
    expect(() => resolveQuickActions({ items: [{ name: "Zonas", effect: "zones" }] })).toThrow(/quick_actions\.items\[0\]/);
    expect(() => resolveQuickActions({ items: [{ ...LOOP, panel: "starting_player" }] })).toThrow(/panel/);
    expect(() => resolveQuickActions({ items: [{ ...LOOP, active: 3 }] })).toThrow(/active must be an entity id/);
    expect(() => resolveQuickActions({ items: [{ ...LOOP, active: "nodot" }] })).toThrow(/active must be an entity id/);
    expect(() => resolveQuickActions({ items: [{ ...LOOP, stop_name: "" }] })).toThrow(/stop_name/);
    expect(() => resolveQuickActions({ items: [{ ...SCENE, stop_name: "Parar" }] })).toThrow(/stop_name is only for script\.turn_on/);
    expect(() => resolveQuickActions("navidad")).toThrow(/`quick_actions` must be/);
    expect(() => resolveQuickActions({ items: "x" })).toThrow(/quick_actions\.items must be a list/);
    expect(() => resolveQuickActions({ title: 3, items: [SCENE] })).toThrow(/quick_actions\.title/);
    expect(() => resolveQuickActions({ items: [SCENE], extra: 1 })).toThrow(/quick_actions\.extra is unknown/);
  });
});

describe("quickActive", () => {
  const [music, scene, loop] = resolveQuickActions([MUSIC, SCENE, LOOP])!.items;

  it("is on while its script runs", () => {
    expect(quickActive(loop, { "script.rojo_verde": st("on") })).toBe(true);
    expect(quickActive(loop, { "script.rojo_verde": st("off") })).toBe(false);
    expect(quickActive(loop, {})).toBe(false);
  });

  it("follows its `active` entity (on or playing)", () => {
    expect(quickActive(music, { "media_player.sala": st("playing") })).toBe(true);
    expect(quickActive(music, { "media_player.sala": st("on") })).toBe(true);
    expect(quickActive(music, { "media_player.sala": st("idle") })).toBe(false);
    expect(quickActive(music, { "media_player.sala": st("paused") })).toBe(false);
    expect(quickActive(music, { "media_player.sala": st("unavailable") })).toBe(false);
  });

  it("a scene without `active` is never on (scenes are instantaneous)", () => {
    expect(quickActive(scene, { "scene.clasica": st("2026-12-07T10:00:00Z") })).toBe(false);
  });
});

describe("quickTap", () => {
  const [music, scene, loop] = resolveQuickActions([MUSIC, SCENE, LOOP])!.items;

  it("runs when not active", () => {
    expect(quickTap(music, { "media_player.sala": st("idle") })).toBe("run");
    expect(quickTap(scene, {})).toBe("run");
    expect(quickTap(loop, {})).toBe("run");
  });

  it("stops a running script, or an active one that has a stop_with", () => {
    expect(quickTap(loop, { "script.rojo_verde": st("on") })).toBe("stop");
    expect(quickTap(music, { "media_player.sala": st("playing") })).toBe("stop");
  });

  it("runs again when only its active entity is on and there is no clean way to stop it", () => {
    const [a] = resolveQuickActions([{ ...LOOP, active: "light.a" }])!.items;
    expect(quickTap(a, { "light.a": st("on") })).toBe("run");
  });

  it("a scene with an `active` entity still just runs", () => {
    const [a] = resolveQuickActions([{ ...SCENE, active: "light.a" }])!.items;
    expect(quickActive(a, { "light.a": st("on") })).toBe(true);
    expect(quickTap(a, { "light.a": st("on") })).toBe("run");
  });
});

describe("card config", () => {
  it("resolveConfig carries quick_actions (null when omitted)", () => {
    expect(resolveConfig({ type: "custom:ha-plano-3d-card", lights: [] } as never).quickActions).toBeNull();
    const r = resolveConfig({ type: "custom:ha-plano-3d-card", lights: [], quick_actions: { title: "Navidad", items: [SCENE] } } as never);
    expect(r.quickActions?.title).toBe("Navidad");
    expect(r.quickActions?.items[0].target.entity_id).toBe("scene.clasica");
  });
});

describe("quickFits", () => {
  it("fits every button in one row of equal cells at least 64 px wide (phone layout)", () => {
    // 390 px phone: 8 px margins and the pill's 2 px padding leave 370 px; 5 buttons get 74 px each
    expect(quickFits(5, 390)).toBe(true);
    expect(quickFits(5, 360)).toBe(true);
  });

  it("does not fit when a cell would be narrower than 64 px (the row then scrolls)", () => {
    expect(quickFits(6, 360)).toBe(false);
    expect(quickFits(8, 390)).toBe(false);
  });

  it("fits before the stage has been measured", () => {
    expect(quickFits(5, 0)).toBe(true);
  });
});

const pl = (state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id: "x", state, attributes }) as HassEntity;
const NEXT = { name: "Siguiente canción", icon: "mdi:skip-next", service: "media_player.media_next_track", target: { entity_id: ["media_player.grupo", "media_player.parlante"] } };

describe("media_player.media_next_track items", () => {
  it("are accepted in quick_actions with one player or a list (group first, then fallbacks)", () => {
    const [one] = resolveQuickActions([{ ...NEXT, target: { entity_id: "media_player.grupo" } }])!.items;
    expect(one).toMatchObject({ service: "media_player.media_next_track", target: { entity_id: "media_player.grupo" }, targets: ["media_player.grupo"] });
    const [list] = resolveQuickActions([NEXT])!.items;
    expect(list.targets).toEqual(["media_player.grupo", "media_player.parlante"]);
    expect(list.target.entity_id).toBe("media_player.grupo");
  });

  it("keep the item index in errors and need media_player targets", () => {
    expect(() => resolveQuickActions([SCENE, { ...NEXT, target: { entity_id: "light.a" } }])).toThrow(/quick_actions\.items\[1\]\.target\.entity_id must be a media_player/);
    expect(() => resolveQuickActions([{ ...NEXT, target: { entity_id: [] } }])).toThrow(/media_player/);
    expect(() => resolveQuickActions([{ ...NEXT, name: "" }])).toThrow(/quick_actions\.items\[0\] needs a name/);
    expect(() => resolveQuickActions([{ ...NEXT, stop_name: "x" }])).toThrow(/stop_name is only for script\.turn_on/);
  });

  it("are still rejected in the Escenas actions (only quick buttons skip tracks)", () => {
    expect(() => resolveQuickActions([{ ...NEXT, service: "media_player.media_play" }])).toThrow(/service/);
  });
});

describe("show_when / quickVisible", () => {
  it("an item without show_when (and not a track skip) is always visible", () => {
    const [scene] = resolveQuickActions([SCENE])!.items;
    expect(quickVisible(scene, {})).toBe(true);
  });

  it("show_when: visible only while that entity is on or playing", () => {
    const [a] = resolveQuickActions([{ ...SCENE, show_when: "media_player.sala" }])!.items;
    expect(a.showWhen).toEqual(["media_player.sala"]);
    expect(quickVisible(a, { "media_player.sala": pl("playing") })).toBe(true);
    expect(quickVisible(a, { "media_player.sala": pl("paused") })).toBe(false);
    expect(quickVisible(a, {})).toBe(false);
    expect(() => resolveQuickActions([{ ...SCENE, show_when: "nodot" }])).toThrow(/show_when must be an entity id/);
  });

  it("a track skip is visible while one of its players plays (show_when defaults to its targets)", () => {
    const [n] = resolveQuickActions([NEXT])!.items;
    expect(quickVisible(n, { "media_player.grupo": pl("idle"), "media_player.parlante": pl("playing") })).toBe(true);
    expect(quickVisible(n, { "media_player.grupo": pl("idle"), "media_player.parlante": pl("idle") })).toBe(false);
  });
});

describe("quickTarget", () => {
  const [n] = resolveQuickActions([NEXT])!.items;

  it("the first of its players that is playing (the group, else the speaker alone)", () => {
    expect(quickTarget(n, { "media_player.grupo": pl("playing"), "media_player.parlante": pl("playing") })).toBe("media_player.grupo");
    expect(quickTarget(n, { "media_player.grupo": pl("idle"), "media_player.parlante": pl("playing") })).toBe("media_player.parlante");
  });

  it("the first one when none plays; the plain target for other items", () => {
    expect(quickTarget(n, {})).toBe("media_player.grupo");
    const [scene] = resolveQuickActions([SCENE])!.items;
    expect(quickTarget(scene, {})).toBe("scene.clasica");
  });
});

describe("nowPlaying", () => {
  const [n] = resolveQuickActions([NEXT])!.items;

  it("title and artist of the player it would skip, only while it plays", () => {
    expect(nowPlaying(n, { "media_player.grupo": pl("playing", { media_title: "Canción", media_artist: "Artista" }) })).toEqual({ title: "Canción", artist: "Artista" });
    expect(nowPlaying(n, { "media_player.grupo": pl("idle"), "media_player.parlante": pl("playing", { media_title: "Otra" }) })).toEqual({ title: "Otra" });
    expect(nowPlaying(n, { "media_player.grupo": pl("paused", { media_title: "Canción" }) })).toBeNull();
    expect(nowPlaying(n, { "media_player.grupo": pl("playing", { media_title: "" }) })).toBeNull();
  });

  it("is null for items that are not track skips", () => {
    const [scene] = resolveQuickActions([SCENE])!.items;
    expect(nowPlaying(scene, {})).toBeNull();
  });
});
