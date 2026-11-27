import { describe, expect, it } from "vitest";
import { drawOverlay, opaqueColor, overlayText, pickRecordingMime, recordBitrate, recordSize } from "../src/day-video";

describe("recording format", () => {
  it("prefers MP4 when the browser records it, else WebM VP9, VP8, any", () => {
    expect(pickRecordingMime((m) => m.startsWith("video/mp4"))).toEqual({ mime: "video/mp4;codecs=avc1", ext: "mp4" });
    expect(pickRecordingMime((m) => m === "video/mp4")).toEqual({ mime: "video/mp4", ext: "mp4" });
    expect(pickRecordingMime((m) => m.startsWith("video/webm"))).toEqual({ mime: "video/webm;codecs=vp9", ext: "webm" });
    expect(pickRecordingMime((m) => m === "video/webm;codecs=vp8" || m === "video/webm")).toEqual({ mime: "video/webm;codecs=vp8", ext: "webm" });
    expect(pickRecordingMime(() => false)).toBeNull();
    expect(
      pickRecordingMime((m) => {
        if (m.includes("mp4")) throw new Error("unknown");
        return true;
      }),
    ).toEqual({ mime: "video/webm;codecs=vp9", ext: "webm" });
  });

  it("bitrate grows with the size, within 2.5–12 Mbit/s", () => {
    expect(recordBitrate(1280, 720)).toBe(3_300_000);
    expect(recordBitrate(1920, 1080)).toBe(7_500_000);
    expect(recordBitrate(320, 200)).toBe(2_500_000);
    expect(recordBitrate(4000, 3000)).toBe(12_000_000);
  });

  it("size: even sides, the long one at most 1920", () => {
    expect(recordSize(1101, 561)).toEqual({ width: 1100, height: 560 });
    expect(recordSize(3840, 2160)).toEqual({ width: 1920, height: 1080 });
    expect(recordSize(1000, 2400)).toEqual({ width: 800, height: 1920 });
    expect(recordSize(0, 0)).toEqual({ width: 2, height: 2 });
  });
});

describe("background", () => {
  it("keeps an opaque colour, replaces an empty or transparent one", () => {
    expect(opaqueColor("rgb(22, 25, 34)")).toBe("rgb(22, 25, 34)");
    expect(opaqueColor(" #161922 ")).toBe("#161922");
    expect(opaqueColor("rgba(0, 0, 0, 0)")).toBe("#161922");
    expect(opaqueColor("transparent", "#000")).toBe("#000");
    expect(opaqueColor("")).toBe("#161922");
    expect(opaqueColor(undefined)).toBe("#161922");
    expect(opaqueColor("#11223300")).toBe("#161922");
    expect(opaqueColor("rgba(10, 10, 10, 0.5)")).toBe("rgba(10, 10, 10, 0.5)");
  });
});

describe("overlay", () => {
  const t = Date.parse("2026-11-14T17:30:00Z");
  it("time and date in HA's time zone and language", () => {
    const es = overlayText({ t, timeZone: "America/Santiago", lang: "es", weather: "lluvia", sunElevation: 12 });
    expect(es.time).toBe("14:30");
    expect(es.date).toMatch(/sáb.*14.*nov.*2026/);
    expect(es).toMatchObject({ sky: "sun", weather: "Lluvia", mark: "Plano 3D" });
    const en = overlayText({ t, timeZone: "Europe/Madrid", lang: "en", sunElevation: -10 });
    expect(en.time).toBe("18:30");
    expect(en.date).toMatch(/Sat.*Nov.*14.*2026/);
    expect(en).toMatchObject({ sky: "moon", weather: "" });
  });

  it("no location: no sky icon; past midnight stays 00:xx (24 h clock)", () => {
    const o = overlayText({ t: Date.parse("2026-11-14T00:05:00Z"), timeZone: "UTC", lang: "en" });
    expect(o.sky).toBeNull();
    expect(o.time).toBe("00:05");
  });

  it("draws the time, the date with the weather and the mark", () => {
    const texts: string[] = [];
    const noop = () => {};
    const ctx = new Proxy(
      {
        fillText: (s: string) => texts.push(s),
        measureText: (s: string) => ({ width: s.length * 10 }),
        createLinearGradient: () => ({ addColorStop: noop }),
      } as Record<string, unknown>,
      { get: (o, k) => (k in o ? o[k as string] : noop), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
    drawOverlay(ctx, 1280, 720, { time: "14:30", date: "sáb, 14 nov 2026", sky: "sun", weather: "Lluvia", mark: "Plano 3D" });
    expect(texts).toEqual(["14:30", "sáb, 14 nov 2026 · Lluvia", "Plano 3D"]);
  });
});
