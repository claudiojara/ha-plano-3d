/**
 * Three.js objects for the optional "Ambiente" effects (currently the pumpkin). Each factory builds everything it needs
 * (geometry, materials, canvas textures) and its dispose() frees all of it, so a disabled option
 * holds no GPU or canvas memory. The vignette is CSS only (see the card).
 */
import {
  AdditiveBlending,
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Frustum,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
  type Camera,
  type Object3D,
} from "three";
import { flicker, type AmbienceKey } from "./ambience";
import { LightningClock } from "./weather";
import type { RoomSpec } from "./room";
import { beadLayout, bokehLayout, paintDrops, sliderLayout, windowPlanes } from "./rain-glass";

/**
 * Ambience drawn in 3D (the vignette is CSS; walls and views are handled by the scene itself): the pumpkin,
 * rain on the windows (manual switch or the real weather) and, from the real weather only, snow and fog.
 */
export type SceneAmbienceKey = Extract<AmbienceKey, "pumpkin" | "window_rain"> | "window_storm" | "window_snow" | "window_fog" | "window_clear" | "window_frost";

export interface AmbienceEffect {
  object: Object3D;
  /** per-frame update (seconds); only effects that animate have it */
  animate?: (t: number) => void;
  /** one static frame (reduced motion) */
  still?: () => void;
  /** room lights changed (world position, color, 0..1 output); only effects that react have it */
  setLights?: (lights: { pos: Vector3; color: Color; k: number }[]) => void;
  /** false while animating would be wasted (e.g. the effect is off screen); default true */
  active?: (camera: Camera) => boolean;
  /** day or night outside (the windows' exterior is lighter by day) */
  setDay?: (day: boolean) => void;
  /** where the sun is: a unit vector from the room towards it (room x east, y south, z up), null when unknown */
  setSun?: (dir: readonly [number, number, number] | null) => void;
  dispose(): void;
}

type World = (x: number, y: number, z: number) => [number, number, number];
/** Same mapping as scene.ts worldOf, as plain numbers: room (x east, y south, z up) -> world. */
const worldFor =
  (room: RoomSpec): World =>
  (x, y, z) => [x - room.size.length / 2, z, y - room.size.depth / 2];

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** Frees a canvas texture and the pixel buffer of its canvas. */
function disposeCanvasTexture(t: CanvasTexture) {
  const c = t.image as HTMLCanvasElement;
  t.dispose();
  c.width = c.height = 0;
}

function glowTexture(): CanvasTexture {
  const [c, g] = canvas(64, 64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Low-poly jack-o'-lantern on a corner of the dining table (off the board games): emissive body and face plus an additive glow (no PointLight). */
function createPumpkin(world: World, spot: [number, number], radius: number, tableZ: number): AmbienceEffect {
  const group = new Group();
  const R = radius;
  const body = new SphereGeometry(R, 9, 6);
  body.scale(1, 0.78, 1);
  const bodyMat = new MeshStandardMaterial({ color: 0xd0601a, emissive: 0xff5a00, emissiveIntensity: 0.3, roughness: 0.7, flatShading: true });
  const stem = new CylinderGeometry(0.01, 0.016, 0.045, 5);
  const stemMat = new MeshStandardMaterial({ color: 0x4d5a2a, roughness: 0.9, flatShading: true });
  // carved face: two triangle eyes and a jagged mouth, just in front of the body
  const z = R * 0.97;
  const face = new BufferGeometry();
  // prettier-ignore
  face.setAttribute("position", new BufferAttribute(new Float32Array([
    -0.05, 0.012, z, -0.015, 0.012, z, -0.032, 0.04, z,
    0.015, 0.012, z, 0.05, 0.012, z, 0.032, 0.04, z,
    -0.055, -0.015, z * 0.98, 0.055, -0.015, z * 0.98, 0, -0.045, z * 0.98,
  ]), 3));
  const faceMat = new MeshBasicMaterial({ color: 0xffb347, toneMapped: false, side: DoubleSide });
  const glowTex = glowTexture();
  const glowMat = new SpriteMaterial({ map: glowTex, color: 0xff8a2a, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 });
  const bodyMesh = new Mesh(body, bodyMat);
  const stemMesh = new Mesh(stem, stemMat);
  stemMesh.position.y = R * 0.78 + 0.015;
  const faceMesh = new Mesh(face, faceMat);
  const glow = new Sprite(glowMat);
  glow.scale.setScalar(0.6);
  glow.renderOrder = 2;
  group.add(bodyMesh, stemMesh, faceMesh, glow);
  // south-east corner of the table top; the face looks at the home camera (south-east)
  group.position.set(...world(spot[0], spot[1], tableZ + R * 0.78));
  group.rotation.y = Math.atan2(4.8, 6.4);
  const warm = new Color();
  const apply = (k: number) => {
    bodyMat.emissiveIntensity = 0.15 + 0.4 * k;
    faceMat.color.copy(warm.setRGB(1, 0.62 * k + 0.1, 0.22 * k, SRGBColorSpace));
    glowMat.opacity = 0.25 + 0.45 * k;
  };
  apply(0.85);
  return {
    object: group,
    animate: (t) => apply(flicker(t)),
    still: () => apply(0.85),
    dispose() {
      for (const g of [body, stem, face]) g.dispose();
      for (const m of [bodyMat, stemMat, faceMat, glowMat]) m.dispose();
      disposeCanvasTexture(glowTex);
    },
  };
}

/** Out-of-focus night exterior: dark gradient plus soft warm/cool light discs, no building shapes. */
function bokehTexture(): CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S, S);
  const sky = g.createLinearGradient(0, 0, 0, S);
  sky.addColorStop(0, "#04060c");
  sky.addColorStop(0.55, "#0a0e1a");
  sky.addColorStop(1, "#151826");
  g.fillStyle = sky;
  g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = "lighter";
  for (const b of bokehLayout()) {
    const x = b.x * S;
    const y = b.y * S;
    const r = b.r * S;
    const rgb = b.warm ? "255,168,82" : "110,165,255";
    // bokeh disc: nearly flat inside, soft rim (a defocused point light)
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${rgb},${(b.alpha * 0.8).toFixed(3)})`);
    grad.addColorStop(0.6, `rgba(${rgb},${(b.alpha * 0.6).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping; // each window looks at a different stretch of the lights
  return t;
}

function dropTexture(w: number, h: number, data: Uint8Array): DataTexture {
  const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const RAIN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Two bead layers (static drops fading in/out by phase) and two slider layers (scrolled down by time),
// as in halloween.dev; the summed normals offset the lookup into the bokeh texture (refraction).
// Between drops the exterior is sampled blurrier and darker (fogged glass).
const RAIN_FRAG = /* glsl */ `
uniform sampler2D uBokeh;
uniform sampler2D uBeads;
uniform sampler2D uSliders;
uniform float uTime;
uniform float uMotion;
uniform vec2 uScale;
uniform float uPhase;
uniform float uDay;
// up to 4 nearby room lights reflected on the wet glass: xy = position in pane UV, z = blob radius
uniform vec3 uLP[4];
uniform vec3 uLC[4];
varying vec2 vUv;
vec3 bead(vec2 uv) {
  vec4 t = texture2D(uBeads, uv);
  float life = fract(uTime * 0.025 + uPhase + t.a);
  float k = mix(1.0, smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.78, 1.0, life)), uMotion);
  return vec3((t.rg * 2.0 - 1.0) * t.b * k, t.b * k);
}
vec3 slider(vec2 uv) {
  vec4 t = texture2D(uSliders, uv);
  return vec3((t.rg * 2.0 - 1.0) * t.b, t.b);
}
void main() {
  vec2 p = vUv * uScale + vec2(uPhase * 3.1, uPhase * 1.7);
  float tt = (uTime + uPhase * 40.0) * uMotion;
  vec2 bv = vec2(vUv.x * 0.8 + uPhase, vUv.y);
  vec3 b1 = bead(p);
  vec3 b2 = bead(p * 1.7 + vec2(0.37, 0.61));
  vec3 s1 = slider(vec2(p.x, p.y * 0.5 + tt * 0.045));
  vec3 s2 = slider(vec2(p.x * 1.4 + 0.3, p.y * 0.7 + tt * 0.07));
  vec2 n = b1.xy * 0.8 + b2.xy * 0.5 + s1.xy + s2.xy * 0.7;
  float thick = clamp(b1.z + b2.z * 0.8 + s1.z + s2.z * 0.8, 0.0, 1.0);
  vec3 fogged = texture2D(uBokeh, bv, 2.5).rgb * 0.62 + vec3(0.02, 0.024, 0.034);
  vec3 drop = texture2D(uBokeh, bv - n * 0.12, 1.0).rgb * 1.7 + vec3(0.03, 0.033, 0.045);
  vec3 col = mix(fogged, drop, thick);
  // dark rim and a small highlight make each drop read as a lens
  float edge = smoothstep(0.35, 1.0, length(n)) * thick;
  col *= 1.0 - 0.28 * edge;
  float spec = pow(max(dot(normalize(vec3(n, 0.7)), normalize(vec3(-0.4, 0.6, 0.7))), 0.0), 28.0);
  col += vec3(0.5, 0.52, 0.58) * spec * thick;
  // by day: an overcast grey exterior instead of the night city (drops keep their dark rim and highlight)
  col = mix(col, vec3(0.5, 0.55, 0.6) * (0.8 + 0.3 * thick) * (1.0 - 0.22 * edge) + vec3(0.4) * spec * thick, uDay * 0.85);
  // soft reflections of the room lights, sharper and stronger where the glass is wet (drops)
  for (int i = 0; i < 4; i++) {
    vec2 d = (vUv + n * 0.04 - uLP[i].xy) * uScale;
    float blob = exp(-dot(d, d) / (uLP[i].z * uLP[i].z));
    col += uLC[i] * blob * (0.25 + 0.75 * thick);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Rain on every window's glass (WALLS openings with fill "window"), seen from inside: one plane per
 * window with the same shader (one compiled program) and the same drop/bokeh textures; each window
 * only has its own UV scale (so drops stay round) and phase. All built on enable, freed on disable.
 */
function createWindowRain(room: RoomSpec): AmbienceEffect {
  const world = worldFor(room);
  const bokeh = bokehTexture();
  const beads = dropTexture(512, 512, paintDrops(512, 512, beadLayout()));
  const sliders = dropTexture(256, 512, paintDrops(256, 512, sliderLayout()));
  const TILE = 1.25; // metres of glass per bead tile
  const group = new Group();
  const panes = windowPlanes(room.walls, room.size).map((w) => {
    const mat = new ShaderMaterial({
      uniforms: {
        uBokeh: { value: bokeh },
        uBeads: { value: beads },
        uSliders: { value: sliders },
        uTime: { value: 0 },
        uMotion: { value: 1 },
        uScale: { value: [w.width / TILE, w.height / TILE] },
        uPhase: { value: w.phase },
        uDay: { value: 0 },
        uLP: { value: [0, 1, 2, 3].map(() => new Vector3()) },
        uLC: { value: [0, 1, 2, 3].map(() => new Vector3()) },
      },
      vertexShader: RAIN_VERT,
      fragmentShader: RAIN_FRAG,
    });
    const mesh = new Mesh(new PlaneGeometry(w.width, w.height), mat);
    mesh.position.set(...world(...w.center));
    // room inward normal -> world (x, z up -> y, y south -> z); the plane's front (+z) faces it
    const normal = new Vector3(w.inward[0], w.inward[2], w.inward[1]);
    mesh.rotation.y = Math.atan2(normal.x, normal.z);
    group.add(mesh);
    return { mesh, mat, normal, w };
  });
  return {
    object: group,
    setDay(day) {
      for (const p of panes) p.mat.uniforms.uDay.value = day ? 1 : 0;
    },
    setLights(lights) {
      const local = new Vector3();
      for (const p of panes) {
        p.mesh.updateMatrixWorld();
        // the 4 strongest lights in front of this pane, by output / distance²
        const near = lights
          .map((l) => {
            p.mesh.worldToLocal(local.copy(l.pos));
            const u = local.x / p.w.width + 0.5;
            const v = local.y / p.w.height + 0.5;
            const dz = Math.max(0.3, local.z);
            return { u, v, dz, l, score: local.z > 0 && u > -0.3 && u < 1.3 && v > -0.3 && v < 1.3 ? l.k / (dz * dz) : 0 };
          })
          .filter((x) => x.score > 0.004)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4);
        const lp = p.mat.uniforms.uLP.value as Vector3[];
        const lc = p.mat.uniforms.uLC.value as Vector3[];
        for (let i = 0; i < 4; i++) {
          const x = near[i];
          if (!x) {
            lc[i].set(0, 0, 0);
            continue;
          }
          lp[i].set(x.u, x.v, 0.08 + x.dz * 0.06);
          const k = Math.min(0.9, 0.9 * x.score);
          lc[i].set(x.l.color.r * k, x.l.color.g * k, x.l.color.b * k);
        }
      }
    },
    animate(t) {
      for (const p of panes) {
        p.mat.uniforms.uMotion.value = 1;
        p.mat.uniforms.uTime.value = t;
      }
    },
    still() {
      for (const p of panes) p.mat.uniforms.uMotion.value = 0;
    },
    active: panesActive(panes),
    dispose() {
      for (const p of panes) {
        p.mesh.geometry.dispose();
        p.mat.dispose();
      }
      beads.dispose();
      sliders.dispose();
      disposeCanvasTexture(bokeh);
    },
  };
}

/** At least one pane in view and seen from inside (its back face is culled from outside). */
function panesActive(panes: { mesh: Mesh; normal: Vector3 }[]): (camera: Camera) => boolean {
  const frustum = new Frustum();
  const vp = new Matrix4();
  const toCam = new Vector3();
  return (camera) => {
    camera.updateMatrixWorld();
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    return panes.some((p) => toCam.subVectors(camera.position, p.mesh.position).dot(p.normal) > 0 && frustum.intersectsObject(p.mesh));
  };
}

/** One plane per window (inside the glass, facing the room) with the given material. */
function windowPanes(room: RoomSpec, material: (w: ReturnType<typeof windowPlanes>[number]) => ShaderMaterial | MeshBasicMaterial) {
  const world = worldFor(room);
  return windowPlanes(room.walls, room.size).map((w) => {
    const mat = material(w);
    const mesh = new Mesh(new PlaneGeometry(w.width, w.height), mat);
    mesh.position.set(...world(...w.center));
    const normal = new Vector3(w.inward[0], w.inward[2], w.inward[1]);
    mesh.rotation.y = Math.atan2(normal.x, normal.z);
    return { mesh, mat, normal, w };
  });
}

// Snow falling outside, seen through the glass: three layers of procedural flakes (one hashed flake per grid
// cell, drifting sideways), over a grey sky (dark at night). No particles, one plane per window.
const SNOW_FRAG = /* glsl */ `
uniform float uTime;
uniform float uMotion;
uniform float uDay;
uniform vec2 uScale;
uniform float uPhase;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float flakes(vec2 uv, float speed, float size, float t) {
  uv.y += t * speed;
  uv.x += sin(uv.y * 1.7 + t * 0.6) * 0.18;
  vec2 g = floor(uv);
  vec2 f = fract(uv);
  vec2 c = vec2(0.2 + 0.6 * hash(g + 3.1), 0.2 + 0.6 * hash(g + 7.7));
  return smoothstep(size, size * 0.35, length(f - c)) * step(0.3, hash(g));
}
void main() {
  vec2 p = vUv * uScale + vec2(uPhase * 5.0, 0.0);
  float t = (uTime + uPhase * 30.0) * uMotion;
  float s = flakes(p * 5.0, 0.55, 0.11, t) * 0.6 + flakes(p * 9.0 + 3.7, 0.8, 0.1, t) * 0.8 + flakes(p * 15.0 + 1.3, 1.1, 0.09, t);
  vec3 sky = mix(vec3(0.05, 0.06, 0.09), vec3(0.66, 0.7, 0.76), uDay);
  sky *= 0.85 + 0.25 * vUv.y;
  vec3 col = sky + vec3(0.92, 0.94, 0.98) * min(s, 1.0) * mix(0.75, 0.55, uDay);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function createWindowSnow(room: RoomSpec): AmbienceEffect {
  const TILE = 1.25;
  const group = new Group();
  const panes = windowPanes(
    room,
    (w) =>
      new ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uMotion: { value: 1 }, uDay: { value: 0 }, uScale: { value: [w.width / TILE, w.height / TILE] }, uPhase: { value: w.phase } },
        vertexShader: RAIN_VERT,
        fragmentShader: SNOW_FRAG,
      }),
  );
  for (const p of panes) group.add(p.mesh);
  const each = (f: (u: Record<string, { value: unknown }>) => void) => panes.forEach((p) => f((p.mat as ShaderMaterial).uniforms));
  return {
    object: group,
    setDay: (day) => each((u) => (u.uDay.value = day ? 1 : 0)),
    animate: (t) =>
      each((u) => {
        u.uMotion.value = 1;
        u.uTime.value = t;
      }),
    still: () => each((u) => (u.uMotion.value = 0)),
    active: panesActive(panes),
    dispose() {
      for (const p of panes) {
        p.mesh.geometry.dispose();
        p.mat.dispose();
      }
    },
  };
}

/**
 * Frost in the corners of the glass (Christmas mode): white feathery patches drawn once on a small canvas per window
 * (its own aspect, so the corners stay round), on a transparent plane a few millimetres inside the glass, over the
 * rain, snow or fog. Static: costs nothing per frame; a bit dimmer at night.
 */
function createWindowFrost(room: RoomSpec): AmbienceEffect {
  const texes: CanvasTexture[] = [];
  const mats: MeshBasicMaterial[] = [];
  const group = new Group();
  const panes = windowPanes(room, (w) => {
    const W = 256;
    const H = Math.max(64, Math.min(512, Math.round((W * w.height) / Math.max(0.1, w.width))));
    const [c, g] = canvas(W, H);
    const R = Math.min(W, H) * 0.42;
    let seed = Math.floor(w.phase * 1000) + 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H]] as const) {
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      grad.addColorStop(0, "rgba(255,255,255,0.85)");
      grad.addColorStop(0.45, "rgba(255,255,255,0.35)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      // feathery crystals growing out of the corner
      g.strokeStyle = "rgba(255,255,255,0.55)";
      g.lineWidth = 1.2;
      for (let i = 0; i < 9; i++) {
        const a = (Math.atan2(H / 2 - cy, W / 2 - cx) + (rnd() - 0.5) * 1.5);
        const len = R * (0.45 + rnd() * 0.5);
        const ex = cx + Math.cos(a) * len;
        const ey = cy + Math.sin(a) * len;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(ex, ey);
        for (let k = 1; k < 5; k++) {
          const t = k / 5;
          const px = cx + (ex - cx) * t;
          const py = cy + (ey - cy) * t;
          const side = len * 0.12 * (1 - t);
          g.moveTo(px, py);
          g.lineTo(px + Math.cos(a + 0.7) * side, py + Math.sin(a + 0.7) * side);
          g.moveTo(px, py);
          g.lineTo(px + Math.cos(a - 0.7) * side, py + Math.sin(a - 0.7) * side);
        }
        g.stroke();
      }
    }
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    texes.push(tex);
    const m = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    mats.push(m);
    return m;
  });
  for (const p of panes) {
    p.mesh.position.addScaledVector(p.normal, 0.006);
    group.add(p.mesh);
  }
  const setDay = (day: boolean) => mats.forEach((m) => m.color.set(day ? 0xffffff : 0xa9b8cc));
  setDay(false);
  return {
    object: group,
    setDay,
    dispose() {
      for (const p of panes) p.mesh.geometry.dispose();
      mats.forEach((m) => m.dispose());
      texes.forEach(disposeCanvasTexture);
    },
  };
}

/** Fog outside: the glass turns milky (light by day, a dull blue-grey at night). Static: costs nothing per frame. */
function createWindowFog(room: RoomSpec): AmbienceEffect {
  const [c, g] = canvas(4, 64);
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, "rgba(255,255,255,0.78)");
  grad.addColorStop(1, "rgba(255,255,255,0.95)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 64);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const group = new Group();
  const mats: MeshBasicMaterial[] = [];
  const panes = windowPanes(room, () => {
    const m = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    mats.push(m);
    return m;
  });
  for (const p of panes) group.add(p.mesh);
  const setDay = (day: boolean) => mats.forEach((m) => m.color.set(day ? 0xd4d9de : 0x39404c));
  setDay(false);
  return {
    object: group,
    setDay,
    dispose() {
      for (const p of panes) p.mesh.geometry.dispose();
      mats.forEach((m) => m.dispose());
      disposeCanvasTexture(tex);
    },
  };
}

// A clear sky outside (sunny by day, a clear night): painted on the pane, the same from every angle. By day a blue
// sky, paler low down, and the sun where it stands as seen through this window (left or right of it, higher or
// lower), with its halo and a warm wash; at night a deep blue sky with stars. Static: costs nothing per frame.
const CLEAR_FRAG = /* glsl */ `
uniform float uDay;
uniform vec2 uSize;
uniform vec3 uSun;
uniform float uPhase;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 p = vUv * uSize;
  vec3 day = mix(vec3(0.84, 0.9, 0.96), vec3(0.3, 0.56, 0.9), smoothstep(0.0, 1.0, vUv.y));
  float r = clamp(min(uSize.x, uSize.y) * 0.075, 0.05, 0.11);
  float d = length(p - uSun.xy * uSize);
  float k = uSun.z;
  day = mix(day, vec3(1.0, 0.95, 0.82), exp(-d / (r * 7.0)) * 0.55 * k);
  day += vec3(1.0, 0.86, 0.6) * exp(-d / (r * 1.6)) * 0.55 * k;
  day = mix(day, vec3(1.0, 0.99, 0.93), smoothstep(r, r * 0.8, d) * k);
  vec3 night = mix(vec3(0.06, 0.08, 0.16), vec3(0.01, 0.02, 0.06), vUv.y);
  vec2 q = p * 26.0 + uPhase * 17.0;
  vec2 g = floor(q);
  float star = step(0.955, hash(g)) * smoothstep(0.16, 0.0, length(fract(q) - 0.5));
  night += vec3(0.88, 0.92, 1.0) * star * (0.45 + 0.55 * hash(g + 1.3));
  gl_FragColor = vec4(mix(night, day, uDay), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Where the sun shows on a window (pane u, v in 0..1 and how much of it: 0 when it is behind the wall or below the
 * horizon): `dir` towards the sun in room coordinates, `inward` the window's into the room. Seen from inside looking
 * out, the pane's u grows to the right.
 */
export function sunOnPane(dir: readonly [number, number, number] | null, inward: readonly [number, number, number]): [number, number, number] {
  if (!dir) return [0.5, 0.5, 0];
  const nx = -inward[0];
  const ny = -inward[1];
  const front = dir[0] * nx + dir[1] * ny;
  const right = dir[0] * -ny + dir[1] * nx;
  const a = Math.atan2(right, front);
  const el = Math.asin(Math.max(-1, Math.min(1, dir[2])));
  const k = Math.max(0, Math.min(1, Math.cos(a) / 0.35)) * Math.max(0, Math.min(1, el / 0.05));
  return [0.5 + 0.42 * Math.sin(a), 0.24 + 0.68 * Math.min(1, el / ((70 * Math.PI) / 180)), k];
}

function createWindowClear(room: RoomSpec): AmbienceEffect {
  const group = new Group();
  const panes = windowPanes(
    room,
    (w) =>
      new ShaderMaterial({
        uniforms: { uDay: { value: 0 }, uSize: { value: [w.width, w.height] }, uSun: { value: new Vector3(0.5, 0.5, 0) }, uPhase: { value: w.phase } },
        vertexShader: RAIN_VERT,
        fragmentShader: CLEAR_FRAG,
      }),
  );
  for (const p of panes) group.add(p.mesh);
  return {
    object: group,
    setDay: (day) => panes.forEach((p) => ((p.mat as ShaderMaterial).uniforms.uDay.value = day ? 1 : 0)),
    setSun(dir) {
      for (const p of panes) ((p.mat as ShaderMaterial).uniforms.uSun.value as Vector3).set(...sunOnPane(dir, p.w.inward));
    },
    dispose() {
      for (const p of panes) {
        p.mesh.geometry.dispose();
        p.mat.dispose();
      }
    },
  };
}

// A thunderstorm outside, over the rain on the glass: a darker sky, and every few seconds a flash (one or two
// quick pulses) that lights the sky white-blue, with a jagged bolt in one of the windows; the room flashes too
// (a short ambient light). Reduced motion: the dark sky only, no flashes.
const STORM_FRAG = /* glsl */ `
uniform float uFlash;
uniform float uBolt;
uniform float uBoltX;
uniform float uSeed;
uniform float uDay;
uniform vec2 uSize;
varying vec2 vUv;
float h1(float n) { return fract(sin(n) * 43758.5453); }
float n1(float x) { float i = floor(x); float f = fract(x); return mix(h1(i + uSeed), h1(i + 1.0 + uSeed), smoothstep(0.0, 1.0, f)); }
void main() {
  vec2 p = vUv * uSize;
  float y = (1.0 - vUv.y) * uSize.y;
  float reach = uSize.y * (0.55 + 0.4 * h1(uSeed + 3.0));
  float xb = uBoltX * uSize.x + (n1(y * 5.0) - 0.5) * 0.3 + (n1(y * 21.0 + 5.0) - 0.5) * 0.07;
  float dist = abs(p.x - xb);
  float bolt = (smoothstep(0.014, 0.003, dist) + exp(-dist / 0.05) * 0.45) * step(y, reach);
  // a branch off to one side
  float y0 = reach * 0.35;
  float side = h1(uSeed + 7.0) > 0.5 ? 1.0 : -1.0;
  float xr = xb + side * (y - y0) * 0.55 + (n1(y * 17.0 + 9.0) - 0.5) * 0.05;
  float dr = abs(p.x - xr);
  bolt += (smoothstep(0.009, 0.002, dr) + exp(-dr / 0.04) * 0.3) * step(y0, y) * step(y, y0 + reach * 0.3) * 0.8;
  bolt = clamp(bolt * uBolt, 0.0, 1.0);
  vec3 col = mix(mix(vec3(0.02, 0.025, 0.045), vec3(0.03, 0.035, 0.05), uDay), vec3(0.82, 0.87, 1.0), uFlash);
  float a = mix(mix(0.5, 0.4, uDay), 0.75, uFlash);
  col = mix(col, vec3(0.96, 0.97, 1.0), bolt);
  gl_FragColor = vec4(col, max(a, bolt));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function createWindowStorm(room: RoomSpec): AmbienceEffect {
  const group = new Group();
  const panes = windowPanes(
    room,
    (w) =>
      new ShaderMaterial({
        uniforms: { uFlash: { value: 0 }, uBolt: { value: 0 }, uBoltX: { value: 0.5 }, uSeed: { value: 0 }, uDay: { value: 0 }, uSize: { value: [w.width, w.height] } },
        vertexShader: RAIN_VERT,
        fragmentShader: STORM_FRAG,
        transparent: true,
        depthWrite: false,
      }),
  );
  for (const p of panes) {
    // just inside the rain (the frost goes further in)
    p.mesh.position.addScaledVector(p.normal, 0.003);
    group.add(p.mesh);
  }
  const flash = new AmbientLight(0xd8e2ff, 0);
  group.add(flash);
  let seed = 12345;
  const clock = new LightningClock(() => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
  const each = (f: (u: Record<string, { value: unknown }>, i: number) => void) => panes.forEach((p, i) => f((p.mat as ShaderMaterial).uniforms, i));
  const still = () => {
    flash.intensity = 0;
    each((u) => (u.uFlash.value = u.uBolt.value = 0));
  };
  return {
    object: group,
    setDay: (day) => each((u) => (u.uDay.value = day ? 1 : 0)),
    animate(t) {
      const f = clock.at(t);
      const b = clock.boltAt(t);
      const which = Math.min(panes.length - 1, Math.floor(clock.bolt.pane * panes.length));
      flash.intensity = f * 1.6;
      each((u, i) => {
        u.uFlash.value = f;
        u.uBolt.value = i === which ? b : 0;
        u.uBoltX.value = clock.bolt.x;
        u.uSeed.value = clock.bolt.seed;
      });
    },
    still,
    active: panesActive(panes),
    dispose() {
      group.remove(flash);
      for (const p of panes) {
        p.mesh.geometry.dispose();
        p.mat.dispose();
      }
    },
  };
}

/** The effect for this room, or null when the room has no place for it (no table for the pumpkin, no window). */
export function createAmbienceEffect(key: SceneAmbienceKey, room: RoomSpec): AmbienceEffect | null {
  if (key === "pumpkin") {
    if (!room.pumpkin || !room.table) return null;
    return createPumpkin(worldFor(room), room.pumpkin.spot, room.pumpkin.radius, room.table[2]);
  }
  if (!windowPlanes(room.walls, room.size).length) return null; // no window for the weather
  if (key === "window_snow") return createWindowSnow(room);
  if (key === "window_fog") return createWindowFog(room);
  if (key === "window_clear") return createWindowClear(room);
  if (key === "window_storm") return createWindowStorm(room);
  if (key === "window_frost") return createWindowFrost(room);
  return createWindowRain(room);
}
