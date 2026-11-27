import { describe, expect, it } from "vitest";
import { neutralEffect, snapshotFor, undoCalls, undoable, unchanged } from "../src/undo";
import type { HassEntity } from "../src/types";

const e = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });
const index = (...l: HassEntity[]) => Object.fromEntries(l.map((x) => [x.entity_id, x]));

const BEFORE = index(
  e("light.sofa", "on", { brightness: 200, color_mode: "color_temp", color_temp_kelvin: 2700 }),
  e("light.tv", "off"),
  e("light.mesa", "on", { brightness: 120, color_mode: "hs", rgb_color: [255, 0, 0] }),
  e("cover.blind", "open", { current_position: 60 }),
  e("cover.door", "closed"),
  e("plano_3d.cover_south", "open", { current_position: 100 }),
  e("switch.plug", "off"),
  e("fan.fan", "on", { percentage: 66 }),
  e("media_player.tv", "on"),
  e("climate.ac", "cool"),
  e("light.gone", "unavailable"),
);

describe("snapshotFor", () => {
  it("photographs lights, covers (virtual ones too), switches, fans and the TV's power; not climate nor offline things", () => {
    const snaps = snapshotFor(BEFORE, Object.keys(BEFORE));
    expect(snaps.map((s) => s.entity).sort()).toEqual(["cover.blind", "cover.door", "fan.fan", "light.mesa", "light.sofa", "light.tv", "media_player.tv", "plano_3d.cover_south", "switch.plug"]);
    expect(snaps.find((s) => s.entity === "cover.blind")).toEqual({ kind: "cover", entity: "cover.blind", position: 60, exact: true });
    expect(snaps.find((s) => s.entity === "cover.door")).toEqual({ kind: "cover", entity: "cover.door", position: 0, exact: false });
    expect(snaps.find((s) => s.entity === "fan.fan")).toEqual({ kind: "switch", entity: "fan.fan", on: true, percentage: 66 });
    expect(undoable("climate.ac")).toBe(false);
    expect(undoable("plano_3d.cover_south")).toBe(true);
  });
});

describe("undoCalls", () => {
  it("restores only what changed since the photo", () => {
    const snaps = snapshotFor(BEFORE, Object.keys(BEFORE));
    const after = {
      ...BEFORE,
      ...index(
        e("light.sofa", "off"),
        e("light.tv", "on", { brightness: 255, rgb_color: [255, 255, 255] }),
        e("cover.blind", "open", { current_position: 20 }),
        e("plano_3d.cover_south", "closed", { current_position: 0 }),
        e("fan.fan", "on", { percentage: 33 }),
        e("media_player.tv", "off"),
      ),
    };
    const calls = undoCalls(snaps, after, { mediaOn: (id) => ({ domain: "script", service: "turn_on", data: { entity_id: `script.on_${id.split(".")[1]}` } }) });
    expect(calls).toEqual([
      { domain: "light", service: "turn_off", data: { entity_id: ["light.tv"] } },
      { domain: "light", service: "turn_on", data: { entity_id: "light.sofa", brightness: 200, color_temp_kelvin: 2700 } },
      { domain: "cover", service: "set_cover_position", data: { entity_id: "cover.blind", position: 60 } },
      { domain: "cover", service: "set_cover_position", data: { entity_id: "plano_3d.cover_south", position: 100 } },
      { domain: "fan", service: "turn_on", data: { entity_id: "fan.fan" } },
      { domain: "fan", service: "set_percentage", data: { entity_id: "fan.fan", percentage: 66 } },
      { domain: "script", service: "turn_on", data: { entity_id: "script.on_tv" } },
    ]);
  });

  it("sends nothing when everything is still (or again) as it was", () => {
    const snaps = snapshotFor(BEFORE, Object.keys(BEFORE));
    expect(undoCalls(snaps, BEFORE)).toEqual([]);
    // tiny rounding in what HA reports back is not a change
    const near = { ...BEFORE, ...index(e("light.sofa", "on", { brightness: 201, color_mode: "color_temp", color_temp_kelvin: 2702 }), e("light.mesa", "on", { brightness: 119, rgb_color: [254, 2, 0] })) };
    expect(undoCalls(snaps, near)).toEqual([]);
  });

  it("opens or closes a cover without a position, turns a switch back off, and skips the TV's power-on it cannot do", () => {
    const snaps = snapshotFor(BEFORE, ["cover.door", "switch.plug", "media_player.tv"]);
    const after = { ...BEFORE, ...index(e("cover.door", "open"), e("switch.plug", "on"), e("media_player.tv", "off")) };
    expect(undoCalls(snaps, after)).toEqual([
      { domain: "cover", service: "close_cover", data: { entity_id: "cover.door" } },
      { domain: "switch", service: "turn_off", data: { entity_id: "switch.plug" } },
    ]);
  });

  it("with force (a change from a panel, maybe not reported back yet) puts the photographed entity back anyway", () => {
    const snaps = snapshotFor(BEFORE, ["light.sofa", "cover.blind"]);
    expect(undoCalls(snaps, BEFORE)).toEqual([]);
    expect(undoCalls(snaps, BEFORE, { force: true })).toEqual([
      { domain: "light", service: "turn_on", data: { entity_id: "light.sofa", brightness: 200, color_temp_kelvin: 2700 } },
      { domain: "cover", service: "set_cover_position", data: { entity_id: "cover.blind", position: 60 } },
    ]);
    // still nothing for one that went offline
    expect(undoCalls(snaps, { ...BEFORE, ...index(e("light.sofa", "unavailable"), e("cover.blind", "unavailable")) }, { force: true })).toEqual([]);
  });

  it("a light that went offline or vanished is left alone", () => {
    const snaps = snapshotFor(BEFORE, ["light.sofa"]);
    expect(unchanged(snaps[0], e("light.sofa", "unavailable"))).toBe(true);
    expect(undoCalls(snaps, {})).toEqual([]);
  });
});

describe("light effects", () => {
  const FX = ["Solid", "Rainbow", "Fire 2012", "Breathe"];
  const wled = (effect: string | undefined, extra: Record<string, unknown> = {}) =>
    e("light.strip", "on", { brightness: 150, color_mode: "rgb", rgb_color: [255, 120, 0], effect_list: FX, ...(effect ? { effect } : {}), ...extra });

  it("finds the list's «no effect» entry, whatever its case", () => {
    expect(neutralEffect(FX)).toBe("Solid");
    expect(neutralEffect(["colorloop", "None"])).toBe("None");
    expect(neutralEffect(["Rainbow"])).toBeUndefined();
    expect(neutralEffect(undefined)).toBeUndefined();
  });

  it("puts back the previous effect by name (WLED-like), with colour and brightness", () => {
    const snaps = snapshotFor(index(wled("Rainbow")), ["light.strip"]);
    const after = index(wled("Fire 2012"));
    expect(unchanged(snaps[0], after["light.strip"])).toBe(false);
    expect(undoCalls(snaps, after)).toEqual([
      { domain: "light", service: "turn_on", data: { entity_id: "light.strip", brightness: 150, rgb_color: [255, 120, 0], effect: "Rainbow" } },
    ]);
  });

  it("from «Solid» (or no effect) to an effect: back to the neutral entry with colour and brightness", () => {
    for (const before of [wled("Solid"), wled(undefined), wled("none")]) {
      const snaps = snapshotFor(index(before), ["light.strip"]);
      const after = index(wled("Breathe"));
      expect(undoCalls(snaps, after)).toEqual([
        { domain: "light", service: "turn_on", data: { entity_id: "light.strip", brightness: 150, rgb_color: [255, 120, 0], effect: "Solid" } },
      ]);
      // and the same state again is nothing to undo
      expect(undoCalls(snaps, index(before))).toEqual([]);
    }
  });

  it("an effect change on a colour-temperature light is noticed too (not hidden by the matching kelvin)", () => {
    const ct = (effect?: string) => e("light.hue", "on", { brightness: 90, color_mode: "color_temp", color_temp_kelvin: 3000, effect_list: ["None", "candle"], ...(effect ? { effect } : {}) });
    const snaps = snapshotFor(index(ct("None")), ["light.hue"]);
    expect(undoCalls(snaps, index(ct("candle")))).toEqual([
      { domain: "light", service: "turn_on", data: { entity_id: "light.hue", brightness: 90, color_temp_kelvin: 3000, effect: "None" } },
    ]);
  });

  it("without a neutral entry, only colour and brightness come back", () => {
    const l = (effect?: string) => e("light.x", "on", { brightness: 40, color_mode: "rgb", rgb_color: [0, 0, 255], effect_list: ["Rainbow"], ...(effect ? { effect } : {}) });
    const snaps = snapshotFor(index(l()), ["light.x"]);
    expect(undoCalls(snaps, index(l("Rainbow")))).toEqual([{ domain: "light", service: "turn_on", data: { entity_id: "light.x", brightness: 40, rgb_color: [0, 0, 255] } }]);
  });

  it("a light that was off goes off again (the effect change turned it on)", () => {
    const snaps = snapshotFor(index(e("light.strip", "off", { effect_list: FX })), ["light.strip"]);
    expect(undoCalls(snaps, index(wled("Rainbow")))).toEqual([{ domain: "light", service: "turn_off", data: { entity_id: ["light.strip"] } }]);
  });
});
