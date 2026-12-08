import { describe, expect, it } from "vitest";
import { resolveConfig } from "../src/layout";
import { quickActive, quickTap, resolveQuickActions } from "../src/quick-actions";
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
