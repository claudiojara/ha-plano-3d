/**
 * Public demo: the card in the generic living room on a simulated Home Assistant (the harness's mock and fixture
 * states; nothing leaves the browser). The page is the sky outside the room: its ground follows the visitor's hour,
 * and the sun on the 24 h rail plays the card's «Repetir el día», dragging page and room through a day together.
 * «Build yours» shows the editor with an empty room and turns the rail into three steps.
 * Language: ?lang=es|en, else the browser's.
 */
import "../harness/ha-icon-shim";
import "../harness/ha-expansion-panel-shim";
import "../src/ha-plano-3d-card";
import { FIXTURE_STATES } from "../harness/fixtures";
import { createMockHass } from "../harness/mock-hass";
import { sunAt } from "../src/replay";

type Card = HTMLElement & { setConfig(c: unknown): void; hass: unknown };
type Editor = HTMLElement & { setConfig(c: unknown): void; hass: unknown };
type ReplayCard = { startReplay(): Promise<void>; playReplay(): void; stopReplay(): void; _replay?: { status: string; t: number; start: number; end: number; playing: boolean } };

const params = new URLSearchParams(location.search);
const lang: "es" | "en" = (params.get("lang") ?? navigator.language ?? "en").toLowerCase().startsWith("es") ? "es" : "en";
document.documentElement.lang = lang;

const TEXT = {
  en: {
    headline: "One room, drawn live in Home Assistant.",
    sub: "An open-source dashboard card: lights glow in their real colour, and a tap controls them.",
    sub2: "Blinds, doors and the TV move with their entities.",
    local: "It runs locally: no cloud, no account. This demo runs on a simulated Home Assistant, so nothing leaves your browser.",
    room: "The room",
    build: "Build yours",
    day: "Watch a day in 48 s",
    stop: "Back to now",
    after: "That was a made-up day. In your house it replays the real last 24 hours.",
    install_link: "Install from GitHub",
    install: "Install",
    other: "Español",
    note: "Plano 3D · a Home Assistant Lovelace card",
    sunrise: "Sunrise",
    sunset: "Sunset",
    s1: "Pick the area",
    s2: "Tick what to bring",
    s3: "Tap where each light goes",
  },
  es: {
    headline: "Una habitación, dibujada en vivo en Home Assistant.",
    sub: "Una tarjeta de código abierto para tu panel: las luces brillan con su color real y se controlan tocándolas.",
    sub2: "Las persianas, puertas y la TV se mueven con sus entidades.",
    local: "Corre en local: sin nube, sin cuenta. Esta demo usa un Home Assistant simulado, así que nada sale de tu navegador.",
    room: "La sala",
    build: "Arma la tuya",
    day: "Ver un día en 48 s",
    stop: "Volver a ahora",
    after: "Ese fue un día inventado. En tu casa repite las últimas 24 horas reales.",
    install_link: "Instalar desde GitHub",
    install: "Instalar",
    other: "English",
    note: "Plano 3D · una tarjeta Lovelace para Home Assistant",
    sunrise: "Amanecer",
    sunset: "Atardecer",
    s1: "Elige el área",
    s2: "Marca qué traer",
    s3: "Toca dónde va cada luz",
  },
}[lang];

for (const el of document.querySelectorAll<HTMLElement>("[data-t]")) el.textContent = TEXT[el.dataset.t as keyof typeof TEXT];
document.title = lang === "es" ? "Plano 3D · demo en vivo" : "Plano 3D · live demo";
const other = document.getElementById("lang") as HTMLAnchorElement;
other.href = `?lang=${lang === "es" ? "en" : "es"}${params.get("mode") ? `&mode=${params.get("mode")}` : ""}`;

// the visitor's own time zone; a longitude that matches it (15° an hour) and a mid latitude, so day and night look right
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const longitude = Math.round((-new Date().getTimezoneOffset() / 60) * 15);
const latitude = 40;

// ---------- the sky ----------

const hourOf = (t: number) => {
  const d = new Date(t);
  return d.getHours() + d.getMinutes() / 60;
};
const clockOf = (t: number) => new Date(t).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit", hour12: false });

/** Today's sunrise and sunset (local hours) where the demo's home is, from the card's own solar maths. */
function sunTimes(day: number): { rise: number; set: number } {
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);
  let rise = 6.5;
  let set = 19.5;
  let prev = sunAt(start.getTime(), latitude, longitude).attributes.elevation as number;
  for (let m = 5; m <= 24 * 60; m += 5) {
    const e = sunAt(start.getTime() + m * 60_000, latitude, longitude).attributes.elevation as number;
    if (prev <= -0.833 && e > -0.833) rise = m / 60;
    if (prev > -0.833 && e <= -0.833) set = m / 60;
    prev = e;
  }
  return { rise, set };
}
const SUN = sunTimes(Date.now());

const STOPS = {
  night: { sky: "#141a33", ink: "#f3ecdf", light: false },
  dawn: { sky: "#f0b9a0", ink: "#2a1c2e", light: true },
  day: { sky: "#9cc4e4", ink: "#10243a", light: true },
  dusk: { sky: "#5b3f86", ink: "#fbeedd", light: false },
};
type Stop = keyof typeof STOPS;
/** The sky's keyframes over a day (hours), placed around sunrise and sunset. */
const KEYS: [number, Stop][] = [
  [SUN.rise - 1.4, "night"],
  [SUN.rise, "dawn"],
  [SUN.rise + 2, "day"],
  [SUN.set - 2, "day"],
  [SUN.set, "dusk"],
  [SUN.set + 1.4, "night"],
];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const DARK_INK = "#10243a";
const LIGHT_INK = "#f3ecdf";

/** The sky at an hour: the two keyframes around it, mixed in oklch; whichever ink reads better on that mix. */
function skyAt(h: number): { sky: string; ink: string; light: boolean; mid: boolean } {
  const ks = [[KEYS[KEYS.length - 1][0] - 24, KEYS[KEYS.length - 1][1]] as [number, Stop], ...KEYS, [KEYS[0][0] + 24, KEYS[0][1]] as [number, Stop]];
  let i = 0;
  while (i < ks.length - 2 && ks[i + 1][0] <= h) i++;
  const [h0, a] = ks[i];
  const [h1, b] = ks[i + 1];
  const p = Math.min(1, Math.max(0, (h - h0) / (h1 - h0 || 1)));
  const pct = Math.round((1 - p) * 100);
  const sky = a === b || pct === 100 ? STOPS[a].sky : pct === 0 ? STOPS[b].sky : `color-mix(in oklch, ${STOPS[a].sky} ${pct}%, ${STOPS[b].sky})`;
  // the mix's luminance (an sRGB estimate of the oklch mix) decides the ink: the one with more contrast
  const ca = rgb(STOPS[a].sky);
  const cb = rgb(STOPS[b].sky);
  const L = lum(ca.map((v, k) => v * (pct / 100) + cb[k] * (1 - pct / 100)));
  const light = contrast(L, lum(rgb(DARK_INK))) >= contrast(L, lum(rgb(LIGHT_INK)));
  // a mid-value sky: the deepest ink, and secondary text as strong as primary, so body text holds 4.5:1
  const base = light ? DARK_INK : LIGHT_INK;
  const mid = contrast(L, lum(rgb(base))) < 6;
  const ink = mid ? (light ? "#03070d" : "#ffffff") : base;
  return { sky, ink, light, mid };
}

const root = document.documentElement;
const themeMeta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement;
let lastTone = "";
function paintSky(t: number) {
  const s = skyAt(hourOf(t));
  root.style.setProperty("--sky", s.sky);
  root.style.setProperty("--ink", s.ink);
  if (s.mid) root.style.setProperty("--ink-2", s.ink);
  else root.style.removeProperty("--ink-2");
  const tone = s.light ? "light" : "dark";
  if (tone !== lastTone) {
    root.dataset.tone = tone;
    lastTone = tone;
  }
  themeMeta.content = getComputedStyle(document.body).backgroundColor;
}

// ---------- the rail ----------

const rail = document.getElementById("rail")!;
const ticks = document.getElementById("ticks")!;
const sunBtn = document.getElementById("sun") as HTMLButtonElement;
const sunLabel = document.getElementById("sunlabel")!;
const sunClock = document.getElementById("clock")!;
const glyph = document.getElementById("sunglyph")!;
const capBtn = document.getElementById("suncap") as HTMLButtonElement;
const capLabel = document.getElementById("suncaplabel")!;
const capClock = document.getElementById("suncapclock")!;
const PLAY = "M8 5.5v13l11-6.5z";
const STOP = "M7 7h10v10H7z";
const pct = (h: number) => `${((((h % 24) + 24) % 24) / 24) * 100}%`;

{
  const frag = document.createDocumentFragment();
  const band = (from: number, to: number) => {
    const b = document.createElement("div");
    b.className = "night-band";
    b.style.left = pct(from);
    b.style.width = `${((to - from) / 24) * 100}%`;
    frag.appendChild(b);
  };
  band(0, SUN.rise);
  band(SUN.set, 24);
  for (let h = 0; h <= 24; h++) {
    const tk = document.createElement("div");
    tk.className = `tick${h % 6 === 0 ? " major" : ""}`;
    tk.style.left = h === 24 ? "calc(100% - 1px)" : pct(h);
    frag.appendChild(tk);
    if (h % 3 === 0 && h < 24) {
      const lab = document.createElement("span");
      lab.className = `hour${h % 6 === 0 ? " six" : ""}`;
      lab.style.left = pct(h);
      lab.dataset.h = String(h);
      lab.textContent = `${String(h).padStart(2, "0")}`;
      if (h === 0) lab.style.transform = "none";
      frag.appendChild(lab);
    }
  }
  const at = (h: number) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return clockOf(d.getTime() + h * 3600_000);
  };
  for (const [h, label] of [[SUN.rise, TEXT.sunrise], [SUN.set, TEXT.sunset]] as const) {
    const mk = document.createElement("span");
    mk.className = "mk";
    mk.style.left = pct(h);
    mk.dataset.h = String(h);
    mk.textContent = `${label} ${at(h)}`;
    frag.appendChild(mk);
  }
  ticks.appendChild(frag);
}

function placeSun(t: number) {
  const h = hourOf(t);
  // nothing on the rail hides under the disc: the ring's radius plus half the label, in hours at this width
  const perHour = rail.clientWidth / 24 || 1;
  for (const el of ticks.querySelectorAll<HTMLElement>(".hour, .mk")) {
    const at = Number(el.dataset.h);
    const d = Math.abs(at - h); // the rail is a straight line, 00 to 24
    el.classList.toggle("hide", d * perHour < 30 + el.offsetWidth / 2);
  }
  sunBtn.style.left = pct(h);
  sunBtn.classList.toggle("flip", h > 15);
  sunClock.textContent = clockOf(t);
  capClock.textContent = clockOf(t);
}

// ---------- the card ----------

const ROOM = {
  type: "custom:ha-plano-3d-card",
  room: "generic",
  area: "salon",
  lights: [
    { entity: "light.tv_left", position: [1.3, 0, 2.0], kind: "sconce" },
    { entity: "light.tv_right", position: [3.7, 0, 2.0], kind: "sconce" },
    { entity: "light.armchair_lamp", position: [4.0, 3.5, 1.5], kind: "ufo", power: "sensor.armchair_lamp_power" },
    { entity: "light.floor_lamp", position: [0.6, 3.4, 1.6], kind: "pedestal" },
  ],
  tv: { entity: "media_player.living_room_tv" },
  weather: "weather.forecast_home",
  covers: [{ entity: "cover.persiana_sala", window: "east" }],
  openings: [
    { entity: "binary_sensor.puerta_sala", door: "south" },
    { entity: "binary_sensor.ventana_sala", window: "east" },
  ],
  climate: [{ entity: "climate.aire_sala", position: [0.75, 0, 2.15], power: "sensor.aire_sala_power" }],
  switches: [{ entity: "fan.ventilador_sala", position: [4.45, 0.55, 0] }],
  readings: [
    { name: lang === "es" ? "Sala" : "Room", position: [2.6, 1.6, 1], entities: ["sensor.living_room_temperature", "sensor.living_room_humidity"] },
    { name: lang === "es" ? "Afuera" : "Outside", entities: ["weather.forecast_home"] },
  ],
  residents: true,
};
const EMPTY = { type: "custom:ha-plano-3d-card", room: "generic" };
// the stage follows the page's --stage-h (smaller on phones, taller while a day plays)
const HEIGHT = "var(--stage-h)";

let card: Card | undefined;
let editor: Editor | undefined;
const mock = createMockHass(FIXTURE_STATES, (h) => {
  if (card) card.hass = h;
  if (editor) editor.hass = h;
}, undefined, lang, true, { time_zone: tz, country: null, latitude, longitude });
// the card's sun is the page's sun
{
  const s = sunAt(Date.now(), latitude, longitude);
  mock.external("sun.sun", s.state, { friendly_name: "Sun", elevation: s.attributes.elevation, azimuth: s.attributes.azimuth });
}

const slot = document.getElementById("slot")!;
const side = document.getElementById("side")!;
const steps = document.getElementById("steps")!;
let mode: "room" | "build" = "room";
let lastConfig: Record<string, unknown> = EMPTY;

async function show(next: "room" | "build") {
  mode = next;
  document.body.dataset.mode = mode;
  document.body.classList.remove("after", "replay");
  for (const b of document.querySelectorAll<HTMLButtonElement>("button[data-mode]")) b.setAttribute("aria-selected", String(b.dataset.mode === mode));
  slot.replaceChildren();
  side.replaceChildren();
  editor = undefined;
  card = document.createElement("ha-plano-3d-card") as Card;
  const config = { ...(mode === "room" ? ROOM : EMPTY), height: HEIGHT };
  lastConfig = config;
  card.setConfig(config);
  card.hass = mock.hass;
  slot.appendChild(card);
  renderSteps();
  if (mode === "build") {
    // wired like Home Assistant's edit dialog: config-changed → the preview's setConfig; «Ubicar» answers here
    card.setAttribute("editor-preview", "");
    const Card = customElements.get("ha-plano-3d-card") as unknown as { getConfigElement(): Promise<Editor> };
    const ed = await Card.getConfigElement();
    ed.setConfig(config);
    ed.hass = mock.hass;
    ed.addEventListener("config-changed", (e) => {
      lastConfig = (e as CustomEvent<{ config: Record<string, unknown> }>).detail.config;
      card?.setConfig({ ...lastConfig, height: HEIGHT });
      renderSteps();
    });
    side.appendChild(ed);
    editor = ed;
  }
}

/** «Build yours»: the rail's three steps, the sun on the one the editor is at. */
function renderSteps() {
  if (mode !== "build") return steps.replaceChildren();
  const lights = Array.isArray(lastConfig.lights) ? lastConfig.lights.length : 0;
  const at = !lastConfig.area ? 0 : lights ? 2 : 1;
  const xs = [1 / 6, 3 / 6, 5 / 6];
  const frag = document.createDocumentFragment();
  [TEXT.s1, TEXT.s2, TEXT.s3].forEach((label, i) => {
    const dot = document.createElement("span");
    dot.className = "stepdot";
    dot.style.left = `${xs[i] * 100}%`;
    const s = document.createElement("span");
    s.className = `step${i === at ? " now" : i < at ? " done" : ""}`;
    s.style.left = `${xs[i] * 100}%`;
    s.textContent = `${i + 1}. ${label}`;
    frag.append(dot, s);
  });
  const sun = document.createElement("span");
  sun.className = "stepsun";
  sun.setAttribute("aria-hidden", "true");
  sun.style.left = `${xs[at] * 100}%`;
  frag.appendChild(sun);
  steps.replaceChildren(frag);
}

// ---------- «Watch a day» ----------

const replay = () => (card as unknown as ReplayCard | undefined)?._replay;
let busy = false;

async function toggleDay() {
  const c = card as unknown as ReplayCard | undefined;
  if (!c || busy) return;
  if (replay()) {
    c.stopReplay();
    return;
  }
  busy = true;
  document.body.classList.remove("after");
  document.body.classList.add("replay");
  await c.startReplay();
  for (let i = 0; i < 40 && replay()?.status === "loading"; i++) await new Promise((r) => setTimeout(r, 100));
  busy = false;
  if (replay()?.status !== "ready") {
    document.body.classList.remove("replay");
    return;
  }
  c.playReplay();
}

/** One loop keeps sky, sun and labels in step with the card (live time, or the replayed one). */
let wasPlaying = false;
function frame() {
  const r = mode === "room" ? replay() : undefined;
  const t = r?.status === "ready" ? r.t : Date.now();
  paintSky(t);
  placeSun(t);
  const active = !!r;
  rail.classList.toggle("playing", !!r?.playing);
  sunLabel.textContent = active ? TEXT.stop : TEXT.day;
  capLabel.textContent = sunLabel.textContent;
  sunBtn.setAttribute("aria-label", `${sunLabel.textContent} (${sunClock.textContent})`);
  glyph.setAttribute("d", active ? STOP : PLAY);
  // the day ran to its end: say what it was
  if (wasPlaying && r && !r.playing && r.t >= r.end - 60_000) document.body.classList.add("after");
  if (!active && !busy) document.body.classList.remove("replay");
  wasPlaying = !!r?.playing;
  requestAnimationFrame(frame);
}

sunBtn.addEventListener("click", () => void toggleDay());
capBtn.addEventListener("click", () => void toggleDay());
// «Ubicar» on a phone: the editor sits under the room, so bring the room into view for the tap
window.addEventListener("ha-plano-3d-place", (e) => {
  if ((e as CustomEvent).detail && card && card.getBoundingClientRect().bottom < window.innerHeight * 0.6) card.scrollIntoView({ behavior: "smooth", block: "start" });
});
for (const b of document.querySelectorAll<HTMLButtonElement>("button[data-mode]"))
  b.addEventListener("click", () => {
    const next = b.dataset.mode as "room" | "build";
    if (next === mode) return;
    const url = new URL(location.href);
    url.searchParams.set("mode", next);
    history.replaceState(null, "", url);
    void show(next);
  });
void show(params.get("mode") === "build" ? "build" : "room");
requestAnimationFrame(frame);
