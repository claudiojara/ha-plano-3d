/**
 * Geometry of element parts (elements.ts) in world coordinates, ready to merge: every geometry is non-indexed with
 * position, normal and color (no uv), so all the solid parts of a room become a few meshes. Pictures and clocks are
 * meshes of their own (they carry a texture). Also the ribbed lamp shade and the clock face.
 */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  BoxGeometry,
} from "three";
import type { ResolvedPart } from "./elements";

type WorldOf = (x: number, y: number, z: number) => Vector3;

/** Room direction -> world direction (x east, y up, z south). */
const worldDir = (d: [number, number, number]) => new Vector3(d[0], d[2], d[1]).normalize();

/**
 * A ribbed lamp shade: a body of revolution whose radius steps up along fins that twist as they climb.
 * barrel: an ellipse-like barrel; globe: a rounder ball. Height along world y, centred on the origin.
 */
export function ribbedShade(height: number, width: number, fins: number, twist: number, profile: "barrel" | "globe", columns = 48, rows = 18): BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const radius = profile === "globe" ? (width / 2) * Math.pow(Math.sin(Math.PI * (0.12 + 0.8 * t)), 0.55) : (width / 2) * Math.sqrt(Math.max(0, 1 - ((t - 0.45) / 0.62) ** 2));
    for (let c = 0; c <= columns; c++) {
      const a = (c / columns) * Math.PI * 2;
      let f = fins ? (fins * a) / (Math.PI * 2) + twist * fins * t * 0.35 : 0;
      f -= Math.floor(f);
      const rr = Math.max(0.002, radius * (fins ? 0.84 + 0.2 * f : 1));
      pos.push(Math.cos(a) * rr, (t - 0.5) * height, Math.sin(a) * rr);
    }
  }
  const w = columns + 1;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) {
      const a = r * w + c,
        b = a + 1,
        d = a + w,
        e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const UP = new Vector3(0, 1, 0);
const FRONT = new Vector3(0, 0, 1);

/** The world transform of a flat part (image, clock): a plane facing `normal`, centred on `at`. */
export function placeFlat(g: BufferGeometry, p: ResolvedPart, w: WorldOf): BufferGeometry {
  const n = worldDir(p.normal ?? [0, 1, 0]);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(FRONT, n));
  const c = w(...p.at);
  g.translate(c.x, c.y, c.z);
  return g;
}

/** A part's solid geometry in world coordinates (non-indexed, no uv, vertex colors set by the caller). */
export function partGeometry(p: ResolvedPart, w: WorldOf): BufferGeometry | undefined {
  let g: BufferGeometry;
  switch (p.kind) {
    case "box": {
      const [x0, x1, y0, y1, z0, z1] = p.box!;
      g = new BoxGeometry(x1 - x0, z1 - z0, y1 - y0);
      const c = w((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      g.translate(c.x, c.y, c.z);
      break;
    }
    case "cylinder": {
      const a = w(...p.from!),
        b = w(...p.to!);
      const dir = b.clone().sub(a);
      const seg = p.segments ?? (Math.max(...p.radius!) > 0.06 ? 20 : 8);
      g = new CylinderGeometry(p.radius![0], p.radius![1], dir.length(), seg, 1, !!p.open);
      g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, dir.normalize()));
      const m = a.clone().add(b).multiplyScalar(0.5);
      g.translate(m.x, m.y, m.z);
      break;
    }
    case "sphere": {
      const seg = p.segments ?? 16;
      g = new SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.7)));
      g.scale(p.radii![0], p.radii![2], p.radii![1]);
      const c = w(...p.at);
      g.translate(c.x, c.y, c.z);
      break;
    }
    case "torus": {
      g = new TorusGeometry(p.radii![0], p.radii![1], 6, 32);
      g.applyQuaternion(new Quaternion().setFromUnitVectors(FRONT, worldDir(p.normal ?? [0, 0, 1])));
      const c = w(...p.at);
      g.translate(c.x, c.y, c.z);
      break;
    }
    case "shade": {
      const s = p.shade!;
      g = ribbedShade(s.height, s.width, s.fins, s.twist, s.profile);
      const c = w(...p.at);
      g.translate(c.x, c.y, c.z);
      break;
    }
    default:
      return undefined;
  }
  g.deleteAttribute("uv");
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  return flat;
}

/** Bakes a colour (and a per-face tint, from the normal) into a geometry's vertex colors. */
export function paint(g: BufferGeometry, color: Color, shade?: (ny: number) => number): void {
  const n = g.getAttribute("normal");
  const col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const k = shade ? shade(n.getY(i)) : 1;
    col[i * 3] = color.r * k;
    col[i * 3 + 1] = color.g * k;
    col[i * 3 + 2] = color.b * k;
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
}

/** A flat picture (image part) of the given size. */
export function imageGeometry(p: ResolvedPart, w: WorldOf): BufferGeometry {
  return placeFlat(new PlaneGeometry(p.rect![0], p.rect![1]), p, w);
}

/** A clock's round face. */
export function clockGeometry(p: ResolvedPart, w: WorldOf): BufferGeometry {
  return placeFlat(new CircleGeometry(p.rect![0] / 2, 40), p, w);
}

/** Draws a wall clock face with the time `now` (cream face, blue rim, ticks, two hands). */
export function drawClock(canvas: HTMLCanvasElement, now: Date, rim = "#2f4f8a"): void {
  const g = canvas.getContext("2d");
  if (!g) return;
  const n = canvas.width,
    s = n / 2;
  g.clearRect(0, 0, n, n);
  g.fillStyle = "#f6f1e6";
  g.beginPath();
  g.arc(s, s, s - 2, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = rim;
  g.lineWidth = n * 0.07;
  g.beginPath();
  g.arc(s, s, s * 0.86, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#f6f1e6";
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    g.beginPath();
    g.arc(s + Math.cos(a) * s * 0.86, s + Math.sin(a) * s * 0.86, n * 0.016, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "#333";
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    g.lineWidth = k % 3 === 0 ? 4 : 2;
    g.beginPath();
    g.moveTo(s + Math.sin(a) * s * 0.62, s - Math.cos(a) * s * 0.62);
    g.lineTo(s + Math.sin(a) * s * 0.7, s - Math.cos(a) * s * 0.7);
    g.stroke();
  }
  const hand = (a: number, len: number, width: number) => {
    g.lineWidth = width;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(s, s);
    g.lineTo(s + Math.sin(a) * len, s - Math.cos(a) * len);
    g.stroke();
  };
  const h = (now.getHours() % 12) + now.getMinutes() / 60;
  g.strokeStyle = "#222";
  hand((h / 12) * Math.PI * 2, s * 0.38, 6);
  hand((now.getMinutes() / 60) * Math.PI * 2, s * 0.56, 4);
  g.fillStyle = "#222";
  g.beginPath();
  g.arc(s, s, 5, 0, Math.PI * 2);
  g.fill();
}

export function clockTexture(now = new Date()): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  drawClock(c, now);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
