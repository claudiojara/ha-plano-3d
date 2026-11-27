import { describe, expect, it } from "vitest";
import { CAMERA_TV_ID, CameraError, CameraFeed, cameraName, cameraStreamPath, extractJpegs, openCameraStream, retryDelay, resolveCamera, selectTv, type CameraStatus } from "../src/tv-camera";
import type { HassEntity } from "../src/types";

const CAM = "camera.living_room";
import type { Hass } from "../src/types";

const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];
const jpeg = (...body: number[]) => [...SOI, ...body, ...EOI];
const part = (bytes: number[]) => [...new TextEncoder().encode("--ffmpeg\r\nContent-Type: image/jpeg\r\n\r\n"), ...bytes, 13, 10];
const u8 = (a: number[]) => new Uint8Array(a);

describe("selectTv (TV source)", () => {
  it("the camera remembers what the TV was showing and selecting it again restores it", () => {
    const on = selectTv({ tv: "chimenea" }, CAMERA_TV_ID);
    expect(on).toEqual({ tv: CAMERA_TV_ID, before: "chimenea" });
    expect(selectTv(on, CAMERA_TV_ID)).toEqual({ tv: "chimenea" });
  });
  it("from a dark TV, the camera toggles back to off", () => {
    const on = selectTv({}, CAMERA_TV_ID);
    expect(on).toEqual({ tv: CAMERA_TV_ID, before: undefined });
    expect(selectTv(on, CAMERA_TV_ID)).toEqual({ tv: undefined });
  });
  it("another show or Apagar TV replaces the camera", () => {
    const on = selectTv({ tv: "acuario" }, CAMERA_TV_ID);
    expect(selectTv(on, "aurora")).toEqual({ tv: "aurora" });
    expect(selectTv(on, null)).toEqual({ tv: undefined });
  });
});

describe("resolveCamera / cameraName", () => {
  const states = (friendly?: string): Record<string, HassEntity> => ({
    [CAM]: { entity_id: CAM, state: "idle", attributes: friendly ? { friendly_name: friendly } : {}, last_changed: "", last_updated: "" },
  });
  it("is an entity id or { entity, name }; omitted is no camera", () => {
    expect(resolveCamera(undefined)).toBeNull();
    expect(resolveCamera(CAM)).toEqual({ entity: CAM });
    expect(resolveCamera({ entity: CAM, name: "Cámara de seguridad" })).toEqual({ entity: CAM, name: "Cámara de seguridad" });
    expect(() => resolveCamera("light.tv_backlight")).toThrow(/camera/);
    expect(() => resolveCamera({ name: "x" })).toThrow(/camera\.entity/);
  });
  it("is named by the config, else the entity's friendly_name, else Cámara", () => {
    expect(cameraName({ entity: CAM, name: "Puerta" }, states("Cam SD"))).toBe("Puerta");
    expect(cameraName({ entity: CAM }, states("Cam SD"))).toBe("Cam SD");
    expect(cameraName({ entity: CAM }, states())).toBe("Cámara");
    expect(cameraName({ entity: CAM }, {})).toBe("Cámara");
  });
});

describe("cameraStreamPath", () => {
  it("is HA's MJPEG proxy for the entity, with no token in it", () => {
    expect(cameraStreamPath(CAM)).toBe("/api/camera_proxy_stream/camera.living_room");
  });
  it("rejects anything that is not a camera entity id", () => {
    for (const bad of ["light.tv_backlight", "camera.", "camera.a/../../api/states", "camera.a?token=x", ""]) expect(() => cameraStreamPath(bad)).toThrow();
  });
});

describe("extractJpegs (multipart MJPEG)", () => {
  it("returns every complete frame between the multipart headers", () => {
    const a = jpeg(1, 2, 3);
    const b = jpeg(4, 5);
    const { frames, rest } = extractJpegs(u8([...part(a), ...part(b)]));
    expect(frames.map((f) => [...f])).toEqual([a, b]);
    expect(rest.length).toBeLessThanOrEqual(1);
  });
  it("keeps an unfinished frame for the next chunk, even when a marker is split", () => {
    const a = jpeg(7, 0xff, 0x00, 8);
    const bytes = part(a);
    let rest: Uint8Array = new Uint8Array();
    const out: number[][] = [];
    for (let i = 0; i < bytes.length; i += 3) {
      const chunk = u8(bytes.slice(i, i + 3));
      const buf = new Uint8Array(rest.length + chunk.length);
      buf.set(rest);
      buf.set(chunk, rest.length);
      const r = extractJpegs(buf);
      out.push(...r.frames.map((f) => [...f]));
      rest = r.rest;
    }
    expect(out).toEqual([a]);
  });
  it("drops garbage and an oversized partial frame", () => {
    expect(extractJpegs(u8([1, 2, 3, 0xff])).frames).toEqual([]);
    expect(extractJpegs(u8([1, 2, 3, 0xff])).rest.length).toBeLessThanOrEqual(1);
    const big = extractJpegs(u8([...SOI, ...new Array(64).fill(1)]), 32);
    expect(big.frames).toEqual([]);
    expect(big.rest.length).toBe(0);
  });
});

describe("openCameraStream (auth)", () => {
  const ok = () => new Response("x", { status: 200 });
  it("uses the frontend's authenticated fetch: the token never goes in a URL", async () => {
    const seen: { path: string; init?: RequestInit }[] = [];
    const hass = { fetchWithAuth: async (path: string, init?: RequestInit) => (seen.push({ path, init }), ok()) } as unknown as Hass;
    const ctrl = new AbortController();
    await openCameraStream(hass, CAM, ctrl.signal);
    expect(seen).toHaveLength(1);
    expect(seen[0].path).toBe("/api/camera_proxy_stream/camera.living_room");
    expect(seen[0].init?.signal).toBe(ctrl.signal);
  });
  it("otherwise signs the path (auth/sign_path) and fetches the signed URL", async () => {
    const ws: unknown[] = [];
    const urls: string[] = [];
    const hass = {
      callWS: async (msg: unknown) => (ws.push(msg), { path: "/api/camera_proxy_stream/camera.living_room?authSig=SIG" }),
      hassUrl: (p = "") => `http://ha:8123${p}`,
    } as unknown as Hass;
    await openCameraStream(hass, CAM, new AbortController().signal, async (u) => (urls.push(String(u)), ok()));
    expect(ws).toEqual([{ type: "auth/sign_path", path: "/api/camera_proxy_stream/camera.living_room", expires: 30 }]);
    expect(urls).toEqual(["http://ha:8123/api/camera_proxy_stream/camera.living_room?authSig=SIG"]);
  });
  it("HTTP errors become CameraError; 401/403 are fatal (no retry loop: HA ip_ban)", async () => {
    const hass = (status: number) => ({ fetchWithAuth: async () => new Response("", { status }) }) as unknown as Hass;
    await expect(openCameraStream(hass(401), CAM, new AbortController().signal)).rejects.toMatchObject({ status: 401, fatal: true });
    await expect(openCameraStream(hass(403), CAM, new AbortController().signal)).rejects.toMatchObject({ fatal: true });
    await expect(openCameraStream(hass(502), CAM, new AbortController().signal)).rejects.toMatchObject({ status: 502, fatal: false });
    await expect(openCameraStream({} as Hass, CAM, new AbortController().signal)).rejects.toBeInstanceOf(CameraError);
  });
});

describe("retryDelay", () => {
  it("backs off from 2 s up to 30 s", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(retryDelay)).toEqual([2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });
});

describe("CameraFeed", () => {
  /** a fake MJPEG response: the chunks, then the stream stays open until aborted (or ends if `end`) */
  function stream(chunks: number[][], signal: AbortSignal, end = false) {
    return new Response(
      new ReadableStream<Uint8Array>({
        start(c) {
          for (const ch of chunks) c.enqueue(u8(ch));
          if (end) c.close();
          else signal.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")));
        },
      }),
    );
  }
  const flush = () => new Promise((r) => setTimeout(r, 5));

  function setup(opts: { open: (signal: AbortSignal, n: number) => Promise<Response>; fps?: number; now?: () => number }) {
    const frames: number[][] = [];
    const statuses: CameraStatus[] = [];
    const timers: { fn: () => void; ms: number }[] = [];
    const signals: AbortSignal[] = [];
    let opened = 0;
    const feed = new CameraFeed({
      open: (s) => (signals.push(s), opts.open(s, opened++)),
      decode: async (j) => [...j],
      onFrame: (f) => frames.push(f as number[]),
      onStatus: (s) => statuses.push(s),
      fps: opts.fps ?? 10,
      now: opts.now ?? (() => 0),
      schedule: (fn, ms) => {
        const t = { fn, ms };
        timers.push(t);
        return () => timers.splice(timers.indexOf(t), 1);
      },
    });
    return { feed, frames, statuses, timers, signals, opened: () => opened };
  }

  it("connects, goes live on the first frame and draws the latest frame", async () => {
    let t = 0;
    const s = setup({ open: async (sig) => stream([part(jpeg(1)), part(jpeg(2))], sig), now: () => (t += 1000) });
    s.feed.start();
    await flush();
    expect(s.statuses).toEqual(["connecting", "live"]);
    expect(s.frames.at(-1)).toEqual(jpeg(2));
    s.feed.stop();
  });

  it("decodes at most `fps` frames per second (the rest are skipped)", async () => {
    const s = setup({ open: async (sig) => stream([part(jpeg(1)), part(jpeg(2)), part(jpeg(3))], sig), fps: 2, now: () => 100 });
    s.feed.start();
    await flush();
    expect(s.frames).toEqual([jpeg(1)]);
    s.feed.stop();
  });

  it("reconnects with backoff when the stream ends", async () => {
    const s = setup({ open: async (sig) => stream([part(jpeg(1))], sig, true) });
    s.feed.start();
    await flush();
    expect(s.statuses.at(-1)).toBe("retrying");
    expect(s.timers.map((x) => x.ms)).toEqual([2000]);
    s.timers.shift()!.fn();
    await flush();
    expect(s.opened()).toBe(2);
    s.feed.stop();
  });

  it("stops for good on 401/403", async () => {
    const s = setup({ open: async () => Promise.reject(new CameraError(401)) });
    s.feed.start();
    await flush();
    expect(s.statuses).toEqual(["connecting", "denied"]);
    expect(s.timers).toEqual([]);
    expect(s.opened()).toBe(1);
  });

  it("stop() aborts the request, cancels the retry and goes quiet", async () => {
    const s = setup({ open: async (sig) => stream([], sig) });
    s.feed.start();
    await flush();
    s.feed.stop();
    await flush();
    expect(s.signals[0].aborted).toBe(true);
    expect(s.statuses).toEqual(["connecting"]);
    expect(s.timers).toEqual([]);
  });
});
