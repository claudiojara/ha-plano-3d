/**
 * Own elements («elementos propios»): furniture and lamp fixtures made of parts (boxes, cylinders, spheres, rings,
 * ribbed shades, pictures, clocks), each with its own colour, defined once and placed many times.
 *
 * An element is `{ size: [width, depth, height], color?, parts: [...] }`, its parts in its own frame: w across its
 * front (0..width), d from its back to its front (0..depth), z up from the floor. A number can also be a little
 * expression of the size (`"W-0.2"`, `"D/2"`, `"H*0.5+0.02"`), so the element stretches when placed bigger or smaller.
 * A colour is "#rrggbb", or "$color" (the piece's colour) with an optional factor ("$color*0.95", a shade of it).
 *
 * Placed as a piece of furniture: `{ element, at: [x, y], size?, facing: N | S | E | W, turn?, color?, z? }`. The frame
 * follows the facing exactly as the boxes of a room are laid out (x east, y south): see `frameOf`.
 * As a lamp's fixture (`lights[].fixture`): the frame is centred on the lamp's position, w = x, d = y, and the
 * expressions also know CEIL (metres up to the ceiling) and FLOOR (down to the floor); parts with `glow: true` are
 * its shade (they take the light's colour).
 *
 * Elements come from the card's catalog (catalog.ts), `room.elements` (inline) and `room.element_files` (JSON files
 * on this Home Assistant, loaded by the card and registered here). Pure: no three.js.
 */
import type { Box, WallName } from "./room";
import type { RoomPosition } from "./types";

export type Facing = "N" | "S" | "E" | "W";
export type PartKind = "box" | "cylinder" | "sphere" | "torus" | "shade" | "image" | "clock";

export interface ElementDef {
  size: [number, number, number];
  color?: string;
  parts: Record<string, unknown>[];
  /** shown in the editor */
  name?: string;
}

/** A part placed in the room: everything in room coordinates (x east, y south, z up), metres and radians. */
export interface ResolvedPart {
  kind: PartKind;
  /** centre of the part */
  at: RoomPosition;
  /** box: its room-aligned box; image: the plane's rect as a box of zero thickness along its normal */
  box?: Box;
  /** cylinder: end points (room coordinates) */
  from?: RoomPosition;
  to?: RoomPosition;
  /** cylinder: radius at `to` and at `from` */
  radius?: [number, number];
  /** sphere: radii along x, y, z; torus: [ring radius, tube radius] */
  radii?: [number, number, number];
  /** torus, image, clock: the axis it faces along (a unit vector in room coordinates) */
  normal?: RoomPosition;
  /** shade: height, width, fins, twist, profile */
  shade?: {
    height: number;
    width: number;
    fins: number;
    twist: number;
    profile: "barrel" | "globe";
  };
  /** image: path on this Home Assistant; clock: the face's colours */
  src?: string;
  /** image: width and height of the picture; clock: [diameter, diameter] */
  rect?: [number, number];
  segments?: number;
  /** "#rrggbb" (undefined: the piece's finish) */
  color?: string;
  opacity?: number;
  wireframe?: boolean;
  /** a lamp fixture's shade: takes the light's colour */
  glow?: boolean;
  /** open-ended cylinder (a tube) */
  open?: boolean;
}

// ---------- the registry: inline and file elements ----------

const FILES = new Map<string, Record<string, ElementDef>>();
const LISTENERS = new Set<() => void>();
const LOADING = new Map<string, Promise<void>>();

/** Elements of a file once loaded (validated); the card loads them with `loadElementFile`. */
export function registerElementFile(url: string, defs: Record<string, unknown>): void {
  const out: Record<string, ElementDef> = {};
  for (const [name, def] of Object.entries(defs)) out[name] = checkElement(def, `${url} › ${name}`);
  FILES.set(url, out);
  LISTENERS.forEach((f) => f());
}

export const elementFileLoaded = (url: string): boolean => FILES.has(url);

/** Fetches an element file once per page; `onLoad` runs when any file arrives (the card re-applies its config). */
export function loadElementFile(url: string, fetcher: (u: string) => Promise<unknown> = defaultFetch): Promise<void> {
  let p = LOADING.get(url);
  if (!p) {
    p = fetcher(url)
      .then((json) => {
        if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error(`${url} must be a JSON mapping of element names to { size, parts }`);
        const defs = (json as Record<string, unknown>).elements ?? json;
        registerElementFile(url, defs as Record<string, unknown>);
      })
      .catch((e) => {
        console.warn("ha-plano-3d: element file", url, e);
        FILES.set(url, {}); // loaded, empty: its elements stay unknown (and say so)
        LISTENERS.forEach((f) => f());
      });
    LOADING.set(url, p);
  }
  return p;
}

const defaultFetch = (u: string) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));

export function onElementFiles(f: () => void): () => void {
  LISTENERS.add(f);
  return () => LISTENERS.delete(f);
}

/** For tests: forget every loaded file. */
export function clearElementFiles(): void {
  FILES.clear();
  LOADING.clear();
}

// ---------- validation helpers ----------

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const FACINGS: Record<string, Facing> = {
  N: "N",
  S: "S",
  E: "E",
  W: "W",
  O: "W",
};

export function hexOf(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim());
  if (!m) return undefined;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

/** A tiny arithmetic evaluator: numbers, the given variables, + - * / and parentheses. Throws on anything else. */
export function evalExpr(src: string, vars: Record<string, number>): number {
  const s = src.replace(/\s+/g, "");
  let i = 0;
  const fail = (): never => {
    throw new Error(`"${src}" is not a size expression (numbers, ${Object.keys(vars).join(", ")}, + - * / and parentheses)`);
  };
  const atom = (): number => {
    if (s[i] === "(") {
      i++;
      const v = sum();
      if (s[i] !== ")") fail();
      i++;
      return v;
    }
    if (s[i] === "-") {
      i++;
      return -atom();
    }
    const n = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(s.slice(i));
    if (n) {
      i += n[0].length;
      return Number(n[0]);
    }
    const id = /^[A-Z]+/.exec(s.slice(i));
    if (id && id[0] in vars) {
      i += id[0].length;
      return vars[id[0]]!;
    }
    return fail();
  };
  const prod = (): number => {
    let v = atom();
    while (s[i] === "*" || s[i] === "/") {
      const op = s[i++];
      const r = atom();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const sum = (): number => {
    let v = prod();
    while (s[i] === "+" || s[i] === "-") {
      const op = s[i++];
      const r = prod();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const v = sum();
  if (i !== s.length || !Number.isFinite(v)) fail();
  return v;
}

/** An element definition from YAML/JSON, checked (its parts are checked when placed: they need its size). */
export function checkElement(def: unknown, where: string): ElementDef {
  if (!obj(def)) throw new Error(`${where} must be { size: [width, depth, height], parts: [...] }`);
  const size = def.size;
  if (!Array.isArray(size) || size.length !== 3 || !size.every((n) => num(n) && n > 0 && n <= 30)) {
    throw new Error(`${where}.size must be [width, depth, height] in metres`);
  }
  if (!Array.isArray(def.parts) || !def.parts.length || !def.parts.every(obj)) throw new Error(`${where}.parts must be a list of parts ({ box: [...] }, { cylinder: {...} }, …)`);
  const out: ElementDef = {
    size: [size[0], size[1], size[2]],
    parts: def.parts as Record<string, unknown>[],
  };
  if (def.color !== undefined) {
    const c = hexOf(def.color);
    if (!c) throw new Error(`${where}.color must be a colour like "#1f9e9a"`);
    out.color = c;
  }
  if (typeof def.name === "string") out.name = def.name;
  return out;
}

/** "$color", "$color*0.95" or "#hex" against the piece's colour. */
export function partColor(v: unknown, base: string | undefined, where: string): string | undefined {
  if (v === undefined) return base;
  if (typeof v === "string" && v.startsWith("$color")) {
    const k = v === "$color" ? 1 : /^\$color\*(\d*\.?\d+)$/.exec(v.replace(/\s+/g, ""))?.[1];
    if (k === undefined || k === null) throw new Error(`${where}.color: "${v}" must be "$color" or "$color*<factor>"`);
    if (!base) return undefined;
    const f = Number(k);
    const n = parseInt(base.slice(1), 16);
    const ch = [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.min(255, Math.round(c * f)));
    return `#${ch.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
  }
  const c = hexOf(v);
  if (!c) throw new Error(`${where}.color must be "#rrggbb", "$color" or "$color*<factor>"`);
  return c;
}

// ---------- the frame: element coordinates -> room ----------

/**
 * Maps the element's (w, d) to room (x, y) for a footprint [x0, x1, y0, y1] and a facing (where its front looks):
 * S: x0 + w, y0 + d · N: x0 + w, y1 - d · E: x0 + d, y0 + w · W: x1 - d, y0 + w.
 */
export interface Frame {
  map(w: number, d: number, z: number): RoomPosition;
  /** a direction in the element's axes -> room axes */
  dir(w: number, d: number, z: number): RoomPosition;
  vars: Record<string, number>;
}

export function frameOf(x0: number, x1: number, y0: number, y1: number, z0: number, facing: Facing, vars: Record<string, number>): Frame {
  const m: Record<Facing, (w: number, d: number) => [number, number]> = {
    S: (w, d) => [x0 + w, y0 + d],
    N: (w, d) => [x0 + w, y1 - d],
    E: (w, d) => [x0 + d, y0 + w],
    W: (w, d) => [x1 - d, y0 + w],
  };
  const dm: Record<Facing, (w: number, d: number) => [number, number]> = {
    S: (w, d) => [w, d],
    N: (w, d) => [w, -d],
    E: (w, d) => [d, w],
    W: (w, d) => [-d, w],
  };
  return {
    map: (w, d, z) => [...m[facing](w, d), z0 + z],
    dir: (w, d, z) => [...dm[facing](w, d), z],
    vars,
  };
}

/** A lamp fixture's frame: centred on the lamp, w = x, d = y. */
export function fixtureFrame(at: RoomPosition, ceilingHeight: number): Frame {
  return {
    map: (w, d, z) => [at[0] + w, at[1] + d, at[2] + z],
    dir: (w, d, z) => [w, d, z],
    vars: { CEIL: ceilingHeight - at[2], FLOOR: at[2], W: 0, D: 0, H: 0 },
  };
}

// ---------- parts ----------

const r4 = (v: number) => Math.round(v * 10000) / 10000;
const P = (p: RoomPosition): RoomPosition => [r4(p[0]), r4(p[1]), r4(p[2])];

/** Resolves an element's parts in a frame. `base` is the piece's colour ($color). Throws with the part's place. */
export function resolveParts(parts: Record<string, unknown>[], frame: Frame, base: string | undefined, where: string): ResolvedPart[] {
  const n = (v: unknown, at: string): number => {
    if (num(v)) return v;
    if (typeof v === "string") {
      try {
        return evalExpr(v, frame.vars);
      } catch (e) {
        throw new Error(`${at}: ${(e as Error).message}`);
      }
    }
    throw new Error(`${at} must be a number or a size expression like "W-0.2"`);
  };
  const vec = (v: unknown, len: number, at: string): number[] => {
    if (!Array.isArray(v) || v.length !== len) throw new Error(`${at} must be a list of ${len} numbers`);
    return v.map((x, i) => n(x, `${at}[${i}]`));
  };
  const AXES: Record<string, [number, number, number]> = {
    w: [1, 0, 0],
    d: [0, 1, 0],
    z: [0, 0, 1],
  };
  const out: ResolvedPart[] = [];
  parts.forEach((p, i) => {
    const at = `${where}.parts[${i}]`;
    const kinds = (["box", "cylinder", "sphere", "torus", "shade", "image", "clock"] as const).filter((k) => p[k] !== undefined);
    if (kinds.length !== 1) throw new Error(`${at} must be exactly one of box, cylinder, sphere, torus, shade, image, clock`);
    const kind = kinds[0]!;
    const common: Partial<ResolvedPart> = {};
    const c = partColor(p.color, base, at);
    if (c) common.color = c;
    if (p.opacity !== undefined) {
      if (!num(p.opacity) || p.opacity < 0.05 || p.opacity > 1) throw new Error(`${at}.opacity must be 0.05..1`);
      if (p.opacity < 1) common.opacity = p.opacity;
    }
    if (p.wireframe === true) common.wireframe = true;
    if (p.glow === true) common.glow = true;
    const spec = p[kind];
    switch (kind) {
      case "box": {
        const [w0, w1, d0, d1, z0, z1] = vec(spec, 6, `${at}.box`) as [number, number, number, number, number, number];
        const a = frame.map(w0, d0, z0);
        const b = frame.map(w1, d1, z1);
        const box: Box = [r4(Math.min(a[0], b[0])), r4(Math.max(a[0], b[0])), r4(Math.min(a[1], b[1])), r4(Math.max(a[1], b[1])), r4(Math.min(a[2], b[2])), r4(Math.max(a[2], b[2]))];
        if (box[1] - box[0] < 1e-4 || box[3] - box[2] < 1e-4 || box[5] - box[4] < 1e-4) return; // empty: skipped, like the recipes it comes from
        out.push({
          kind,
          at: P([(box[0] + box[1]) / 2, (box[2] + box[3]) / 2, (box[4] + box[5]) / 2]),
          box,
          ...common,
        });
        return;
      }
      case "cylinder": {
        if (!obj(spec)) throw new Error(`${at}.cylinder must be { from: [w, d, z], to: [w, d, z], radius } or { at: [w, d, z], height, radius }`);
        let from: number[], to: number[];
        if (spec.from !== undefined || spec.to !== undefined) {
          from = vec(spec.from, 3, `${at}.cylinder.from`);
          to = vec(spec.to, 3, `${at}.cylinder.to`);
        } else {
          const c3 = vec(spec.at, 3, `${at}.cylinder.at`);
          const h = n(spec.height, `${at}.cylinder.height`);
          from = [c3[0]!, c3[1]!, c3[2]! - h / 2];
          to = [c3[0]!, c3[1]!, c3[2]! + h / 2];
        }
        const rt = n(spec.radius_top ?? spec.radius, `${at}.cylinder.radius`);
        const rb = n(spec.radius_bottom ?? spec.radius, `${at}.cylinder.radius`);
        if (!(rt >= 0 && rb >= 0 && rt + rb > 0)) throw new Error(`${at}.cylinder.radius must be positive`);
        const f = frame.map(from[0]!, from[1]!, from[2]!);
        const t = frame.map(to[0]!, to[1]!, to[2]!);
        if (Math.hypot(t[0] - f[0], t[1] - f[1], t[2] - f[2]) < 1e-4) throw new Error(`${at}.cylinder has no length`);
        out.push({
          kind,
          at: P([(f[0] + t[0]) / 2, (f[1] + t[1]) / 2, (f[2] + t[2]) / 2]),
          from: P(f),
          to: P(t),
          radius: [r4(rt), r4(rb)],
          ...(spec.open === true ? { open: true } : {}),
          ...(num(spec.segments) ? { segments: spec.segments } : {}),
          ...common,
        });
        return;
      }
      case "sphere": {
        if (!obj(spec)) throw new Error(`${at}.sphere must be { at: [w, d, z], radius, scale?: [w, d, z] }`);
        const c3 = vec(spec.at, 3, `${at}.sphere.at`);
        const r = n(spec.radius, `${at}.sphere.radius`);
        if (!(r > 0)) throw new Error(`${at}.sphere.radius must be positive`);
        const s = spec.scale === undefined ? [1, 1, 1] : vec(spec.scale, 3, `${at}.sphere.scale`);
        const d = frame.dir(s[0]!, s[1]!, s[2]!).map(Math.abs);
        out.push({
          kind,
          at: P(frame.map(c3[0]!, c3[1]!, c3[2]!)),
          radii: [r4(r * d[0]!), r4(r * d[1]!), r4(r * d[2]!)],
          ...(num(spec.segments) ? { segments: spec.segments } : {}),
          ...common,
        });
        return;
      }
      case "torus": {
        if (!obj(spec)) throw new Error(`${at}.torus must be { at: [w, d, z], radius, tube, axis?: z | w | d }`);
        const c3 = vec(spec.at, 3, `${at}.torus.at`);
        const ax = AXES[(spec.axis as string) ?? "z"];
        if (!ax) throw new Error(`${at}.torus.axis must be z (lying flat), w or d`);
        const r = n(spec.radius, `${at}.torus.radius`);
        const tube = n(spec.tube, `${at}.torus.tube`);
        if (!(r > 0 && tube > 0)) throw new Error(`${at}.torus radius and tube must be positive`);
        out.push({
          kind,
          at: P(frame.map(c3[0]!, c3[1]!, c3[2]!)),
          radii: [r4(r), r4(tube), 0],
          normal: frame.dir(...ax).map(Math.round) as RoomPosition,
          ...common,
        });
        return;
      }
      case "shade": {
        if (!obj(spec)) throw new Error(`${at}.shade must be { at: [w, d, z], height, width, profile?: barrel | globe, fins?, twist? }`);
        const c3 = vec(spec.at, 3, `${at}.shade.at`);
        const profile = (spec.profile ?? "barrel") as "barrel" | "globe";
        if (profile !== "barrel" && profile !== "globe") throw new Error(`${at}.shade.profile must be barrel or globe`);
        const fins = spec.fins === undefined ? 9 : n(spec.fins, `${at}.shade.fins`);
        const twist = spec.twist === undefined ? 0.9 : n(spec.twist, `${at}.shade.twist`);
        out.push({
          kind,
          at: P(frame.map(c3[0]!, c3[1]!, c3[2]!)),
          shade: {
            height: n(spec.height, `${at}.shade.height`),
            width: n(spec.width, `${at}.shade.width`),
            fins: Math.max(0, Math.round(fins)),
            twist,
            profile,
          },
          ...common,
        });
        return;
      }
      case "image":
      case "clock": {
        if (!obj(spec)) throw new Error(kind === "image" ? `${at}.image must be { src: /local/…, rect: [w0, w1, z0, z1], d }` : `${at}.clock must be { at: [w, d, z], radius }`);
        let center: number[], size: [number, number];
        if (kind === "image") {
          const ok = typeof spec.src === "string" && /^\/[^/\\\s][^\\\s]*$/.test(spec.src);
          if (!ok) throw new Error(`${at}.image.src must be an image path on this Home Assistant starting with / (e.g. /local/cuadro.png)`);
          const [w0, w1, z0, z1] = vec(spec.rect, 4, `${at}.image.rect`) as [number, number, number, number];
          const d = spec.d === undefined ? 0 : n(spec.d, `${at}.image.d`);
          center = [(w0 + w1) / 2, d, (z0 + z1) / 2];
          size = [r4(Math.abs(w1 - w0)), r4(Math.abs(z1 - z0))];
        } else {
          center = vec(spec.at, 3, `${at}.clock.at`);
          const r = n(spec.radius, `${at}.clock.radius`);
          size = [r4(2 * r), r4(2 * r)];
        }
        out.push({
          kind,
          at: P(frame.map(center[0]!, center[1]!, center[2]!)),
          normal: frame.dir(0, 1, 0) as RoomPosition, // they face the element's front
          rect: size,
          ...(kind === "image" ? { src: spec.src as string } : {}),
          ...common,
        });
        return;
      }
    }
  });
  settleSharedFaces(out);
  return out;
}

/** How far a covered face steps back: well under a millimetre, yet more than the depth buffer can mix up. */
export const SHARED_FACE_STEP = 0.0006;

/**
 * Two boxes of a different look that share a face (a back panel flush with the sides, a screen flush with its
 * bezel) would flicker in stripes where they overlap: the depth test can't tell which is in front. The part listed
 * later covers: the earlier one's face steps back a fraction of a millimetre, so the later one is drawn there.
 */
export function settleSharedFaces(parts: ResolvedPart[]) {
  const look = (p: ResolvedPart) => `${p.color ?? ""}|${p.opacity ?? 1}|${!!p.wireframe}|${!!p.glow}`;
  const boxes = parts.filter((p) => p.kind === "box" && p.box);
  const E = 1e-5;
  boxes.forEach((p, i) => {
    const a = p.box!;
    for (const q of boxes.slice(i + 1)) {
      if (look(p) === look(q)) continue;
      const b = q.box!;
      for (let ax = 0; ax < 3; ax++) {
        const [u, v] = [0, 1, 2].filter((k) => k !== ax) as [number, number];
        const over = (k: number) => Math.min(a[2 * k + 1]!, b[2 * k + 1]!) - Math.max(a[2 * k]!, b[2 * k]!);
        if (over(u) <= E || over(v) <= E) continue;
        for (const side of [0, 1]) {
          const k = 2 * ax + side;
          if (Math.abs(a[k]! - b[k]!) > E || a[2 * ax + 1]! - a[2 * ax]! < 3 * SHARED_FACE_STEP) continue;
          a[k] = r4(a[k]! + (side ? -SHARED_FACE_STEP : SHARED_FACE_STEP));
        }
      }
    }
    p.at = P([(a[0] + a[1]) / 2, (a[2] + a[3]) / 2, (a[4] + a[5]) / 2]);
  });
}

// ---------- turned pieces ----------

/** A room point turned `deg` degrees (clockwise seen from above: east towards south) about (cx, cy). */
export function turnPoint(x: number, y: number, deg: number, cx: number, cy: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const [dx, dy] = [x - cx, y - cy];
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** The room-aligned box around box `b` turned `deg` degrees about (cx, cy) (heights unchanged). */
export function turnedBox(b: Box, deg: number, cx: number, cy: number): Box {
  const pts = [
    [b[0], b[2]],
    [b[1], b[2]],
    [b[0], b[3]],
    [b[1], b[3]],
  ].map(([x, y]) => turnPoint(x, y, deg, cx, cy));
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  return [r4(Math.min(...xs)), r4(Math.max(...xs)), r4(Math.min(...ys)), r4(Math.max(...ys)), b[4], b[5]];
}

// ---------- placing an element (a piece of furniture) ----------

export interface Placed {
  parts: ResolvedPart[];
  /** footprint and height in the room: [x0, x1, y0, y1, z0, z1] */
  bounds: Box;
}

/** Looks an element up: inline first, then the loaded files (in order), then the catalog. */
export function findElement(name: string, inline: Record<string, ElementDef>, files: string[], catalog: Record<string, ElementDef>): ElementDef | undefined {
  if (inline[name]) return inline[name];
  for (const f of files) {
    const d = FILES.get(f)?.[name];
    if (d) return d;
  }
  return catalog[name];
}

/** Places `def` as furniture item `item` ({ at, size?, facing?, color?, z? }). */
export function placeElement(def: ElementDef, item: Record<string, unknown>, where: string): Placed {
  const at = item.at;
  if (!Array.isArray(at) || at.length !== 2 || !at.every(num)) throw new Error(`${where}.at must be [x, y] (the centre of its footprint, metres)`);
  const size = item.size ?? def.size;
  if (!Array.isArray(size) || size.length !== 3 || !size.every((v) => num(v) && v > 0 && v <= 30)) throw new Error(`${where}.size must be [width, depth, height] in metres`);
  const facing = FACINGS[(item.facing as string) ?? "S"];
  if (!facing) throw new Error(`${where}.facing must be N, S, E or W (where its front looks)`);
  const z0 = item.z ?? 0;
  if (!num(z0)) throw new Error(`${where}.z must be the height it stands at, in metres`);
  let color = def.color;
  if (item.color !== undefined) {
    color = hexOf(item.color);
    if (!color) throw new Error(`${where}.color must be a colour like "#1f9e9a"`);
  }
  const [W, D, H] = size as [number, number, number];
  const [ex, ey] = facing === "N" || facing === "S" ? [W, D] : [D, W];
  const x0 = at[0] - ex / 2,
    y0 = at[1] - ey / 2;
  const frame = frameOf(x0, x0 + ex, y0, y0 + ey, z0, facing, { W, D, H });
  const parts = resolveParts(def.parts, frame, color, where);
  return {
    parts,
    bounds: [r4(x0), r4(x0 + ex), r4(y0), r4(y0 + ey), r4(z0), r4(z0 + H)],
  };
}

export const WALL_NAMES: readonly WallName[] = ["north", "south", "east", "west"];
