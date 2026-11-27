/**
 * Video mode (README «Video del día»): draws a «Repetir el día» file with no Home Assistant, one frame per seek, for a
 * headless renderer such as HyperFrames. `?file=<url>` loads it (or `__plano3dVideo.load(json)`, or the file picker);
 * `?camera=3d|top|orbit` picks the camera; `?t=<ms>` the first frame.
 *
 *   window.__plano3dVideo = {
 *     ready: Promise<void>,           // resolves once the day is loaded and its first frame drawn
 *     duration(): number,             // the video's length in ms (24 h at one hour per 2 s → 48 000)
 *     seek(ms, frame?): Promise<void>, // resolves after the frame for that time is rendered; `frame` (VideoFrame):
 *                                     //   { day: <ms since epoch>, shot: { mode, angle, tilt, zoom, focus: [entity…] } }
 *                                     //   for a render that sets its own pace and camera (then `ms` is only the
 *                                     //   animations' clock)
 *     setCamera(preset): Promise<void>, // "3d" | "top" | "orbit" (a quarter turn over the video)
 *     load(json): Promise<void>,      // a day file (text or object)
 *     day(): DayFile | undefined,     // the loaded file (range, time zone, location, tracks…)
 *   }
 */
import "../src/ha-plano-3d-card";
import type { DayFile } from "../src/day-file";
import type { VideoFrame } from "../src/ha-plano-3d-card";

type VideoCard = HTMLElement & {
  loadDay(json: unknown): DayFile;
  videoReady(): Promise<void>;
  videoDuration(): number;
  videoSeek(ms: number, frame?: VideoFrame): Promise<void>;
  videoCamera(preset: string): Promise<void>;
};

const params = new URLSearchParams(location.search);
let card: VideoCard | undefined;
let day: DayFile | undefined;
let markReady!: () => void;
let markFailed!: (e: Error) => void;
const ready = new Promise<void>((res, rej) => {
  markReady = res;
  markFailed = rej;
});
ready.catch(() => {}); // (shown on the page; a caller awaiting it still sees the error)
// a seek waits for the previous one: frames are drawn one at a time, in the order asked
let queue: Promise<void> = Promise.resolve();
const serial = (fn: () => Promise<void>) => (queue = queue.then(fn, fn));

async function load(json: unknown): Promise<void> {
  if (card) throw new Error("a day is already loaded (reload the page for another)");
  try {
    const el = document.createElement("ha-plano-3d-card") as VideoCard;
    day = el.loadDay(typeof json === "string" ? json : JSON.parse(JSON.stringify(json)));
    card = el;
    document.getElementById("pick")!.hidden = true;
    document.body.appendChild(el);
    await el.videoReady();
    const cam = params.get("camera");
    if (cam) await el.videoCamera(cam);
    await el.videoSeek(Number(params.get("t") ?? 0) || 0);
    document.documentElement.dataset.ready = "1";
    markReady();
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    showError(err.message);
    markFailed(err);
    throw err;
  }
}

function showError(msg: string) {
  document.getElementById("pick")!.hidden = false;
  document.getElementById("err")!.textContent = msg;
}

const need = () => {
  if (!card) throw new Error("no day loaded yet (await __plano3dVideo.ready)");
  return card;
};

(window as unknown as { __plano3dVideo: unknown }).__plano3dVideo = {
  ready,
  duration: () => card?.videoDuration() ?? 0,
  seek: (ms: number, frame?: VideoFrame) => serial(() => need().videoSeek(ms, frame)),
  setCamera: (preset: string) => serial(() => need().videoCamera(preset)),
  load,
  day: () => day,
};

const file = params.get("file");
if (file) {
  fetch(file)
    .then((r) => {
      if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
      return r.text();
    })
    .then(load)
    .catch((e: Error) => {
      showError(e.message);
      markFailed(e); // (a headless renderer awaiting `ready` hears it too)
    });
} else {
  document.getElementById("pick")!.hidden = false;
  document.getElementById("file")!.addEventListener("change", async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) await load(await f.text()).catch(() => {});
  });
}
