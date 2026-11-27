/**
 * TV shows for the 3D TV (display only): small looping animations drawn on a 256x144 canvas that
 * becomes the TV screen texture. Every show is a pure function of time (no per-show state), so it can
 * pause, resume and restart freely. The frame's average color spills into the 3D room; optionally
 * ("Luces reales siguen la TV") it is sent to real lights, throttled to one call every 2 s.
 * Original content only: the duel uses generic silhouettes and glowing blades (no names or logos).
 */
import type { SimCall } from "./simulation";
import type { HassEntity, Rgb } from "./types";

/** A show's name is in i18n.ts (`tvshow.<id>`). */
export interface TvShow {
  id: string;
}

export const TV_SHOWS: TvShow[] = [
  { id: "duelo" },
  { id: "chimenea" },
  { id: "acuario" },
  { id: "estrellas" },
  { id: "arcade" },
  { id: "lluvia" },
  { id: "partido" },
  { id: "aurora" },
];

const fract = (x: number) => x - Math.floor(x);
/** Deterministic pseudo-random 0..1 from an integer. */
const rnd = (i: number) => fract(Math.sin(i * 127.1 + 311.7) * 43758.5453);

// ---------- duel ----------

export interface Fighter {
  /** 0..1 across the screen */
  x: number;
  /** blade angle (radians, 0 = pointing right, -PI/2 = up) */
  angle: number;
}

export interface Duel {
  a: Fighter;
  b: Fighter;
  /** 0..1 white flash of the last clash (decays fast) */
  flash: number;
}

const CLASH_EVERY = 1.6;

/** Choreography: both fighters sway and swing; the blades meet every 1.6 s with a flash. */
export function duelState(t: number): Duel {
  const phase = fract(t / CLASH_EVERY); // 0.5 = blades meet
  const swing = Math.cos(phase * Math.PI * 2); // -1 at the clash
  const lunge = 0.06 * Math.max(0, -swing);
  const e = (t % CLASH_EVERY) - CLASH_EVERY / 2;
  return {
    a: { x: 0.36 + 0.03 * Math.sin(t * 1.3) + lunge, angle: -0.7 + 0.55 * swing },
    b: { x: 0.64 + 0.03 * Math.sin(t * 1.1 + 1) - lunge, angle: Math.PI + 0.7 - 0.55 * swing },
    flash: e >= 0 ? Math.exp(-e * 9) : 0,
  };
}

function figure(g: CanvasRenderingContext2D, x: number, h: number, facing: 1 | -1, f: Fighter, color: string) {
  const hip = h * 0.72;
  const sh = h * 0.47;
  g.strokeStyle = "#020306";
  g.fillStyle = "#020306";
  g.lineCap = "round";
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(x, hip);
  g.lineTo(x - 6 * facing, h * 0.93);
  g.moveTo(x, hip);
  g.lineTo(x + 7 * facing, h * 0.93);
  g.moveTo(x, hip);
  g.lineTo(x + 2 * facing, sh);
  g.stroke();
  g.beginPath();
  g.arc(x + 3 * facing, sh - 11, 7, 0, Math.PI * 2);
  g.fill();
  const hx = x + 14 * facing;
  const hy = sh + 10;
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(x + 2 * facing, sh + 2);
  g.lineTo(hx, hy);
  g.stroke();
  // glowing blade: wide faint stroke, medium, white core (additive)
  const len = h * 0.42;
  const tx = hx + Math.cos(f.angle) * len;
  const ty = hy + Math.sin(f.angle) * len;
  g.globalCompositeOperation = "lighter";
  for (const [wdt, a, c] of [[9, 0.18, color], [4.5, 0.55, color], [1.8, 1, "#ffffff"]] as const) {
    g.strokeStyle = c;
    g.globalAlpha = a;
    g.lineWidth = wdt;
    g.beginPath();
    g.moveTo(hx, hy);
    g.lineTo(tx, ty);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  return [tx, ty] as const;
}

function duel(g: CanvasRenderingContext2D, t: number, w: number, h: number) {
  const fog = g.createRadialGradient(w / 2, h * 0.55, 10, w / 2, h * 0.55, w * 0.7);
  fog.addColorStop(0, "#2a3346");
  fog.addColorStop(1, "#06070c");
  g.fillStyle = fog;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#0b0d14";
  g.fillRect(0, h * 0.93, w, h * 0.07);
  const d = duelState(t);
  const [ax, ay] = figure(g, d.a.x * w, h, 1, d.a, "#4da3ff");
  const [bx, by] = figure(g, d.b.x * w, h, -1, d.b, "#ff3838");
  if (d.flash > 0.01) {
    const cx = (ax + bx) / 2;
    const cy = (ay + by) / 2;
    const k = Math.floor(t / CLASH_EVERY);
    g.globalCompositeOperation = "lighter";
    g.strokeStyle = "#fff4c8";
    g.lineWidth = 1.2;
    for (let i = 0; i < 20; i++) {
      const ang = rnd(k * 31 + i) * Math.PI * 2;
      const r0 = (1 - d.flash) * 26 + 2;
      const r1 = r0 + 4 + rnd(k * 17 + i) * 8;
      g.globalAlpha = d.flash;
      g.beginPath();
      g.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      g.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      g.stroke();
    }
    g.globalAlpha = d.flash * 0.45;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
}

// ---------- the other shows ----------

function fireplace(g: CanvasRenderingContext2D, t: number, w: number, h: number) {
  g.fillStyle = "#140805";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#2a1a14";
  g.fillRect(w * 0.12, h * 0.12, w * 0.76, h * 0.88);
  g.fillStyle = "#0a0503";
  g.fillRect(w * 0.2, h * 0.25, w * 0.6, h * 0.75);
  const layers: [string, number, number][] = [["#b8310c", 1, 0], ["#f07a18", 0.75, 1.7], ["#ffd36a", 0.45, 3.1]];
  for (const [c, s, o] of layers) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(w * 0.22, h * 0.92);
    for (let i = 0; i <= 12; i++) {
      const x = w * (0.22 + (0.56 * i) / 12);
      const flick = Math.sin(t * 7 + i * 1.9 + o) * 0.06 + Math.sin(t * 13 + i * 0.7) * 0.04;
      const peak = Math.sin((i / 12) * Math.PI);
      g.lineTo(x, h * (0.92 - (0.55 * peak + flick) * s));
    }
    g.lineTo(w * 0.78, h * 0.92);
    g.fill();
  }
  g.fillStyle = "#3a2010";
  g.fillRect(w * 0.26, h * 0.88, w * 0.48, h * 0.06);
  for (let i = 0; i < 14; i++) {
    const y = fract(t * 0.35 + rnd(i));
    g.fillStyle = `rgba(255,170,60,${(1 - y).toFixed(2)})`;
    g.fillRect(w * (0.3 + 0.4 * rnd(i + 50)) + Math.sin(t * 3 + i) * 4, h * (0.85 - y * 0.7), 1.5, 1.5);
  }
}

function aquarium(g: CanvasRenderingContext2D, t: number, w: number, h: number) {
  const water = g.createLinearGradient(0, 0, 0, h);
  water.addColorStop(0, "#0b6f8a");
  water.addColorStop(1, "#04233a");
  g.fillStyle = water;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 6; i++) {
    const x = w * fract(rnd(i) + t * 0.03 * (i % 2 ? 1 : -1));
    const c = g.createRadialGradient(x, h * 0.2, 2, x, h * 0.2, 40);
    c.addColorStop(0, "rgba(120,220,230,0.12)");
    c.addColorStop(1, "rgba(120,220,230,0)");
    g.fillStyle = c;
    g.fillRect(x - 40, 0, 80, h);
  }
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "#c9b48a";
  g.fillRect(0, h * 0.9, w, h * 0.1);
  const colors = ["#ff8a2a", "#ffd23a", "#ff5a7a", "#6ad0ff", "#ffffff"];
  colors.forEach((c, i) => {
    const dir = i % 2 ? 1 : -1;
    const x = w * fract(rnd(i + 9) + dir * t * (0.04 + 0.02 * i));
    const y = h * (0.25 + 0.5 * rnd(i + 3)) + Math.sin(t * 1.3 + i) * 6;
    const tail = Math.sin(t * 9 + i) * 3;
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(x, y, 9, 4.5, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(x - 8 * dir, y);
    g.lineTo(x - 15 * dir, y - 5 + tail);
    g.lineTo(x - 15 * dir, y + 5 + tail);
    g.fill();
  });
  g.fillStyle = "rgba(220,250,255,0.6)";
  for (let i = 0; i < 12; i++) {
    const y = h * (1 - fract(t * 0.25 + rnd(i + 70)));
    g.beginPath();
    g.arc(w * (0.15 + 0.7 * rnd(i + 90)) + Math.sin(t * 2 + i) * 2, y, 1.2 + rnd(i) * 1.3, 0, Math.PI * 2);
    g.fill();
  }
}

function stars(g: CanvasRenderingContext2D, t: number, w: number, h: number) {
  g.fillStyle = "#02030a";
  g.fillRect(0, 0, w, h);
  const jump = Math.max(0, Math.sin(((t % 20) / 20) * Math.PI * 2 - 1.2)); // a hyperspace burst every 20 s
  const speed = 0.25 + jump * 2.2;
  for (let i = 0; i < 300; i++) {
    const z = 1 - fract(rnd(i) + t * speed * 0.15);
    const sx = (rnd(i + 1000) - 0.5) * w * 1.6;
    const sy = (rnd(i + 2000) - 0.5) * h * 1.6;
    const x = w / 2 + sx / (z * 4 + 0.1);
    const y = h / 2 + sy / (z * 4 + 0.1);
    const b = Math.min(1, (1 - z) * 1.4);
    g.strokeStyle = `rgba(${Math.round(190 + 65 * b)},${Math.round(205 + 50 * b)},255,${b.toFixed(2)})`;
    g.lineWidth = 1 + (1 - z);
    const trail = 1 + jump * 18 * (1 - z);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - ((x - w / 2) / w) * trail, y - ((y - h / 2) / h) * trail);
    g.stroke();
  }
}

function arcade(g: CanvasRenderingContext2D, t: number, w: number, h: number) {
  g.fillStyle = "#020a04";
  g.fillRect(0, 0, w, h);
  const tri = (x: number) => 1 - Math.abs(fract(x) * 2 - 1);
  const bx = 0.08 + 0.84 * tri(t * 0.45);
  const by = 0.1 + 0.8 * tri(t * 0.31 + 0.2);
  const green = "#5cff7a";
  g.fillStyle = green;
  g.shadowColor = green;
  g.shadowBlur = 6;
  const py = (target: number, lag: number) => Math.max(0.15, Math.min(0.85, target + Math.sin(t * lag) * 0.08));
  g.fillRect(w * 0.04, h * py(by, 1.7) - 14, 4, 28);
  g.fillRect(w * 0.96 - 4, h * py(by, 2.3) - 14, 4, 28);
  g.fillRect(w * bx - 3, h * by - 3, 6, 6);
  for (let y = 4; y < h; y += 12) g.fillRect(w / 2 - 1, y, 2, 6);
  g.font = "bold 18px monospace";
  g.fillText(String(Math.floor(t / 7) % 10), w * 0.4, 22);
  g.fillText(String(Math.floor(t / 9) % 10), w * 0.57, 22);
  g.shadowBlur = 0;
  g.fillStyle = "rgba(0,0,0,0.28)";
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1); // CRT scanlines
}

function rainyWindow(g: CanvasRenderingContext2D, t: number, w: number, h: number) {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#1a1530");
  bg.addColorStop(1, "#2b2140");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  const lamp = g.createRadialGradient(w * 0.78, h * 0.75, 4, w * 0.78, h * 0.75, 90);
  lamp.addColorStop(0, "rgba(255,190,110,0.55)");
  lamp.addColorStop(1, "rgba(255,190,110,0)");
  g.fillStyle = lamp;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) {
    const x = w * rnd(i + 300);
    const y = h * fract(rnd(i + 400) + t * (0.08 + 0.12 * rnd(i)));
    g.strokeStyle = "rgba(200,210,255,0.25)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y - 14);
    g.lineTo(x, y);
    g.stroke();
    g.fillStyle = "rgba(230,235,255,0.7)";
    g.beginPath();
    g.arc(x, y, 1.6, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#0c0a14";
  g.fillRect(w / 2 - 2, 0, 4, h); // window mullion
}

function football(g: CanvasRenderingContext2D, t: number, w: number, h: number) {
  g.fillStyle = "#1f7a32";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#238a38";
  for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 16, h);
  g.strokeStyle = "rgba(255,255,255,0.8)";
  g.lineWidth = 1.5;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.beginPath();
  g.moveTo(w / 2, 8);
  g.lineTo(w / 2, h - 8);
  g.stroke();
  g.beginPath();
  g.arc(w / 2, h / 2, 18, 0, Math.PI * 2);
  g.stroke();
  const ball = [w * (0.5 + 0.38 * Math.sin(t * 0.37) * Math.cos(t * 0.11)), h * (0.5 + 0.35 * Math.sin(t * 0.53 + 1))];
  for (let i = 0; i < 22; i++) {
    const team = i < 11 ? 0 : 1;
    const home = [w * (team ? 0.6 : 0.4) + (rnd(i) - 0.5) * w * 0.55, h * (0.15 + 0.7 * rnd(i + 40))];
    const pull = 0.25 + 0.3 * rnd(i + 80);
    const x = home[0] + (ball[0] - home[0]) * pull + Math.sin(t * 1.7 + i) * 3;
    const y = home[1] + (ball[1] - home[1]) * pull + Math.cos(t * 1.3 + i) * 3;
    g.fillStyle = team ? "#3a7bff" : "#ff4040";
    g.beginPath();
    g.arc(x, y, 3.2, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(ball[0], ball[1], 2.4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.fillRect(8, 8, 52, 14);
  g.fillStyle = "#ffffff";
  g.font = "bold 10px sans-serif";
  g.fillText(`${Math.floor(t / 37) % 4} - ${Math.floor(t / 53) % 4}`, 18, 19);
}

function aurora(g: CanvasRenderingContext2D, t: number, w: number, h: number) {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#040814");
  sky.addColorStop(1, "#0b1424");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "lighter";
  const bands: [number, string][] = [
    [0.3, "rgba(60,255,160,"],
    [0.42, "rgba(120,120,255,"],
    [0.36, "rgba(190,90,255,"],
  ];
  bands.forEach(([base, col], k) => {
    for (let x = 0; x < w; x += 3) {
      const y = h * (base + 0.08 * Math.sin(x * 0.03 + t * 0.4 + k * 2) + 0.04 * Math.sin(x * 0.07 - t * 0.7 + k));
      const a = 0.12 + 0.1 * Math.sin(x * 0.05 + t * 0.9 + k);
      const grad = g.createLinearGradient(0, y - 30, 0, y + 6);
      grad.addColorStop(0, `${col}0)`);
      grad.addColorStop(1, `${col}${Math.max(0, a).toFixed(2)})`);
      g.fillStyle = grad;
      g.fillRect(x, y - 30, 3, 36);
    }
  });
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "#03050a";
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (0.85 - 0.06 * rnd(x)));
  g.lineTo(w, h);
  g.fill();
}

const DRAW: Record<string, (g: CanvasRenderingContext2D, t: number, w: number, h: number) => void> = {
  duelo: duel,
  chimenea: fireplace,
  acuario: aquarium,
  estrellas: stars,
  arcade,
  lluvia: rainyWindow,
  partido: football,
  aurora,
};

/** Draws one frame of a show at time t (seconds). */
export function drawShow(id: string, g: CanvasRenderingContext2D, t: number, w = 256, h = 144) {
  g.save();
  (DRAW[id] ?? duel)(g, t, w, h);
  g.restore();
}

/** Average RGB of RGBA pixel data (alpha ignored). */
export function averageColor(data: Uint8ClampedArray): Rgb {
  const n = Math.floor(data.length / 4);
  if (!n) return [0, 0, 0];
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    r += data[i * 4];
    g += data[i * 4 + 1];
    b += data[i * 4 + 2];
  }
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
}

/**
 * "Luces reales siguen la TV": at most one call every 2 s, only to available lights (others are
 * skipped); null when there is nothing to send. Goes through the card's gate, so simulation is respected.
 */
export function tvLightCall(rgb: Rgb, now: number, throttle: { last: number }, entities: string[], states: Record<string, HassEntity>): SimCall | null {
  if (now - throttle.last < 2000) return null;
  const ids = entities.filter((id) => states[id] && states[id].state !== "unavailable" && states[id].state !== "unknown");
  if (!ids.length) return null;
  throttle.last = now;
  return { domain: "light", service: "turn_on", data: { entity_id: ids, rgb_color: rgb } };
}
