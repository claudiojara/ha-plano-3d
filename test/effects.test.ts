import { describe, expect, it } from "vitest";
import { EFFECT_IDS, paletteColor, renderEffect, resolveEffect, usesPalette, type FxInput } from "../src/effects";

// The real effect_list of light.tv_backlight (WLED 16.0.1), read from HA on 2026-10-29.
const WLED_LIST = ["Solid", "Blink", "Breathe", "Wipe", "Wipe Random", "Random Colors", "Sweep", "Dynamic", "Colorloop", "Rainbow", "Scan", "Scan Dual", "Fade", "Theater", "Theater Rainbow", "Running", "Saw", "Twinkle", "Dissolve", "Dissolve Rnd", "Sparkle", "Sparkle Dark", "Sparkle+", "Strobe", "Strobe Rainbow", "Strobe Mega", "Blink Rainbow", "Android", "Chase", "Chase Random", "Chase Rainbow", "Chase Flash", "Chase Flash Rnd", "Rainbow Runner", "Colorful", "Traffic Light", "Sweep Random", "Chase 2", "Aurora", "Stream", "Scanner", "Lighthouse", "Fireworks", "Rain", "Tetrix", "Fire Flicker", "Gradient", "Loading", "Rolling Balls", "Fairy", "Two Dots", "Fairytwinkle", "Running Dual", "Image", "Chase 3", "Tri Wipe", "Tri Fade", "Lightning", "ICU", "Multi Comet", "Scanner Dual", "Stream 2", "Oscillate", "Pride 2015", "Juggle", "Palette", "Fire 2012", "Colorwaves", "Bpm", "Fill Noise", "Noise 1", "Noise 2", "Noise 3", "Noise 4", "Colortwinkles", "Lake", "Meteor", "Copy Segment", "Railway", "Ripple", "Twinklefox", "Twinklecat", "Halloween Eyes", "Solid Pattern", "Solid Pattern Tri", "Spots", "Spots Fade", "Glitter", "Candle", "Fireworks Starburst", "Fireworks 1D", "Bouncing Balls", "Sinelon", "Sinelon Dual", "Sinelon Rainbow", "Popcorn", "Drip", "Plasma", "Percent", "Ripple Rainbow", "Heartbeat", "Pacifica", "Candle Multi", "Solid Glitter", "Sunrise", "Phased", "Twinkleup", "Noise Pal", "Sine", "Phased Noise", "Flow", "Chunchun", "Dancing Shadows", "Washing Machine", "Blends", "TV Simulator", "Dynamic Smooth", "PS Fire 1D", "Color Clouds", "Slow Transition"];
const ESPHOME_LIST = ["Rainbow", "Color Wipe", "Scan", "Twinkle", "Random Twinkle", "Fireworks", "Flicker", "Pulse", "Strobe", "Random"];

// WLED effects that show a still pattern: rendered as the solid color.
const STATIC_WLED = ["Solid", "Solid Pattern", "Solid Pattern Tri", "Copy Segment", "Image"];
const N = 144;
const base = (over: Partial<FxInput> = {}): FxInput => ({
  n: N,
  t: 1.234,
  speed: 128,
  intensity: 128,
  colors: [
    [255, 200, 100],
    [0, 0, 0],
    [0, 0, 0],
  ],
  palette: "Default",
  seed: 7,
  ...over,
});
const frame = (name: string, over: Partial<FxInput> = {}) => {
  const out = new Float32Array(N * 3);
  renderEffect(name, base(over), out);
  return out;
};
const px = (f: Float32Array, i: number) => [f[i * 3], f[i * 3 + 1], f[i * 3 + 2]];
const lum = (f: Float32Array, i: number) => f[i * 3] + f[i * 3 + 1] + f[i * 3 + 2];

describe("resolveEffect", () => {
  it("returns null (static) for no effect, Solid and ESPHome None", () => {
    for (const n of [undefined, null, "", "None", "none", "Solid", "off"]) expect(resolveEffect(n as any)).toBeNull();
  });
  it("maps every WLED effect of the TV backlight and every ESPHome built-in to a simulation", () => {
    for (const n of [...WLED_LIST.filter((x) => !STATIC_WLED.includes(x)), ...ESPHOME_LIST]) {
      const r = resolveEffect(n);
      expect(r, n).not.toBeNull();
      expect(EFFECT_IDS).toContain(r!.id);
    }
  });
  it("treats still WLED patterns as static", () => {
    for (const n of STATIC_WLED) expect(resolveEffect(n)).toBeNull();
  });
  it("marks well-known effects exact and unknown/2D ones approximate", () => {
    expect(resolveEffect("Meteor")).toMatchObject({ id: "meteor", exact: true });
    expect(resolveEffect("Chase 3")).toMatchObject({ id: "chase3", exact: true });
    expect(resolveEffect("GEQ")?.exact).toBe(false);
    expect(resolveEffect("Totally New Effect")?.exact).toBe(false);
  });
});

describe("every effect frame function", () => {
  for (const id of EFFECT_IDS) {
    it(`${id}: deterministic, in range, animated`, () => {
      const out1 = new Float32Array(N * 3);
      const out2 = new Float32Array(N * 3);
      renderEffect(id, base(), out1, true);
      renderEffect(id, base(), out2, true);
      const later = [0.37, 0.81, 2.2, 3.71, 7.9].map((t) => {
        const o = new Float32Array(N * 3);
        renderEffect(id, base({ t }), o, true);
        return Array.from(o).join();
      });
      expect(Array.from(out1)).toEqual(Array.from(out2));
      for (const v of out1) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(later.some((f) => f !== Array.from(out1).join())).toBe(true);
    });
  }
});

describe("specific effects", () => {
  it("Meteor: head (brightest) moves with time; trail fades behind it", () => {
    // WLED: position = (ms * (sx/4 + 8)) mod 65536 * len / 65536
    const sx = 45;
    const t = 1.0;
    const f = frame("Meteor", { t, speed: sx, intensity: 199, palette: "* Color 1" });
    const expected = Math.floor((((t * 1000 * (Math.floor(sx / 4) + 8)) % 65536) * N) / 65536);
    let best = 0;
    for (let i = 1; i < N; i++) if (lum(f, i) > lum(f, best)) best = i;
    expect(Math.abs(best - expected)).toBeLessThanOrEqual(Math.ceil(N / 20));
    const ahead = (expected + 20) % N;
    const behind = (expected - 3 + N) % N;
    expect(lum(f, behind)).toBeGreaterThan(lum(f, ahead));
  });

  it("Chase 3: tricolor bands of width 1 + ix/16 using color 3, color 1 and palette", () => {
    const f = frame("Chase 3", { t: 0, intensity: 0, colors: [[255, 0, 0], [0, 255, 0], [0, 0, 255]], palette: "* Color 1" });
    // width 1, it = 0, setPixel(len-1-i): pattern from the end is c3, c1, palette(=c1), c3...
    expect(px(f, N - 1)).toEqual([0, 0, 1]);
    expect(px(f, N - 2)).toEqual([1, 0, 0]);
    expect(px(f, N - 4)).toEqual([0, 0, 1]);
  });

  it("Wipe: fills color 1 progressively over color 2", () => {
    const f = frame("Wipe", { t: 0.3, speed: 128, colors: [[255, 0, 0], [0, 0, 255], [0, 0, 0]] });
    expect(px(f, 0)).toEqual([1, 0, 0]);
    expect(px(f, N - 1)).toEqual([0, 0, 1]);
  });

  it("Blink: whole strip alternates between color 1 and color 2", () => {
    const seen = new Set<string>();
    for (let k = 0; k < 20; k++) {
      const f = frame("Blink", { t: k * 0.11, colors: [[255, 0, 0], [0, 0, 0], [0, 0, 0]] });
      expect(px(f, 0)).toEqual(px(f, N - 1));
      seen.add(px(f, 0).join());
    }
    expect(seen).toEqual(new Set(["1,0,0", "0,0,0"]));
  });

  it("Colorloop: whole strip one hue; Rainbow: hue changes along the strip", () => {
    const c = frame("Colorloop");
    expect(px(c, 0)).toEqual(px(c, N - 1));
    const r = frame("Rainbow");
    expect(px(r, 0)).not.toEqual(px(r, Math.floor(N / 3)));
  });

  it("Breathe / ESPHome Pulse keep the color hue and change brightness", () => {
    const a = frame("Breathe", { t: 0.1, colors: [[255, 0, 0], [0, 0, 0], [0, 0, 0]] });
    expect(a[1]).toBe(0);
    expect(a[2]).toBe(0);
    const b = frame("Pulse", { t: 0.9 });
    expect(px(b, 0)).toEqual(px(b, 10));
  });

  it("Twinkle: only some pixels lit, same seed gives same pixels", () => {
    const f = frame("Twinkle");
    let lit = 0;
    for (let i = 0; i < N; i++) if (lum(f, i) > 0.05) lit++;
    expect(lit).toBeGreaterThan(0);
    expect(lit).toBeLessThan(N);
    expect(Array.from(frame("Twinkle", { seed: 8 }))).not.toEqual(Array.from(f));
  });

  it("Fire 2012: hotter (brighter) near the base than at the top on average", () => {
    let bottom = 0;
    let top = 0;
    for (let k = 0; k < 10; k++) {
      const f = frame("Fire 2012", { t: k * 0.37 });
      for (let i = 0; i < 20; i++) bottom += lum(f, i);
      for (let i = N - 20; i < N; i++) top += lum(f, i);
    }
    expect(bottom).toBeGreaterThan(top);
  });

  it("Running: WLED running_base blends color 2 into the palette mapped along the strip", () => {
    // Orangery has no blue; the primary (blue) must not show
    const f = frame("Running", { colors: [[0, 0, 255], [0, 0, 0], [0, 0, 0]], palette: "Orangery", intensity: 90 });
    let crest = 0;
    for (let i = 0; i < N; i++) {
      expect(f[i * 3 + 2]).toBeLessThan(0.15);
      if (f[i * 3] > 0.8) crest++;
    }
    expect(crest).toBeGreaterThan(0);
  });

  it("Running: Default palette is color 1; wave count is len * (ix >> 2) / 256", () => {
    const f = frame("Running", { colors: [[0, 0, 255], [0, 0, 0], [0, 0, 0]], intensity: 90 });
    for (let i = 0; i < N; i++) expect(f[i * 3]).toBe(0);
    // ix 90 -> x_scale 22 -> 144 * 22 / 256 = 12.4 crests
    let crests = 0;
    for (let i = 1; i < N - 1; i++) if (lum(f, i) > lum(f, i - 1) && lum(f, i) >= lum(f, i + 1)) crests++;
    expect(crests).toBeGreaterThanOrEqual(11);
    expect(crests).toBeLessThanOrEqual(13);
  });

  it("Percent: lights intensity/255 of the strip", () => {
    const f = frame("Percent", { intensity: 128 });
    expect(lum(f, 10)).toBeGreaterThan(0);
    expect(lum(f, N - 5)).toBe(0);
  });
});

describe("usesPalette", () => {
  it("is true for simulations drawn with the selected palette, false for color-only ones", () => {
    for (const n of ["Running", "Saw", "Running Dual", "Gradient", "Colorwaves", "Meteor", "Twinkle", "Fire 2012", "Chase", "Glitter"]) expect(usesPalette(resolveEffect(n)!.id), n).toBe(true);
    for (const n of ["Blink", "Breathe", "Strobe", "Colorloop", "Rainbow", "Wipe", "Candle", "Pride 2015", "Pacifica", "TV Simulator"]) expect(usesPalette(resolveEffect(n)!.id), n).toBe(false);
  });
  it("is consistent with the frames: a palette-using effect changes with the palette, the others do not", () => {
    for (const id of EFFECT_IDS) {
      const a = new Float32Array(N * 3);
      const b = new Float32Array(N * 3);
      renderEffect(id, base({ palette: "Ocean" }), a, true);
      renderEffect(id, base({ palette: "Orangery" }), b, true);
      expect(Array.from(a).join() !== Array.from(b).join(), id).toBe(usesPalette(id));
    }
  });
});

describe("paletteColor", () => {
  it("* Color 1 is the primary color everywhere; * Colors 1&2 has both", () => {
    const cols: FxInput["colors"] = [[255, 0, 0], [0, 255, 0], [0, 0, 255]];
    expect(paletteColor("* Color 1", cols, 0.3)).toEqual([1, 0, 0]);
    expect(paletteColor("* Colors 1&2", cols, 0.1)).toEqual([1, 0, 0]);
    expect(paletteColor("* Colors 1&2", cols, 0.9)).toEqual([0, 1, 0]);
  });
  it("Magenta palette goes from dark to magenta/white; unknown palettes fall back to a rainbow", () => {
    const lo = paletteColor("Magenta", [[0, 0, 0], [0, 0, 0], [0, 0, 0]], 0);
    const mid = paletteColor("Magenta", [[0, 0, 0], [0, 0, 0], [0, 0, 0]], 0.67);
    expect(lo[0] + lo[1] + lo[2]).toBeLessThan(0.1);
    expect(mid[0]).toBeGreaterThan(0.8);
    expect(mid[2]).toBeGreaterThan(0.8);
    const u = paletteColor("Nope", [[0, 0, 0], [0, 0, 0], [0, 0, 0]], 0);
    expect(Math.max(...u)).toBeGreaterThan(0.9);
  });
  it("uses the real WLED palette data (Orangery)", () => {
    expect(paletteColor("Orangery", [[0, 0, 255], [0, 0, 0], [0, 0, 0]], 0)).toEqual([1, 95 / 255, 23 / 255]);
  });
});
