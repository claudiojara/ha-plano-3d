/**
 * Three.js scene: stylized low-poly living + dining room with one rig per light.
 * Renders on demand only (camera moved, state changed, a fade or an animated ambience effect is running)
 * and pauses when hidden.
 */
import { preloadSleighModel, SleighLayer } from "./sleigh-scene";
import { haloScale, PULSE_MS as BEAT_MS, type PulseMode } from "./pulse";
import {
  AdditiveBlending,
  BackSide,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  NearestFilter,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Material,
  Mesh,
  MOUSE,
  TOUCH,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  NoToneMapping,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  TextureLoader,
  PointLight,
  RepeatWrapping,
  RingGeometry,
  LinearFilter,
  Ray,
  Raycaster,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FILL_COLORS } from "./daylight";
import { lightThere, watchLevel } from "./watch-light";
import { approach, CloseCamera, closeLimits, dirOf, entryPose, pieces, sharpLevels, Sharpness, toOrbit, type CloseEnv, type Orbit, type Solid } from "./close-up";
import { orbitSpeed } from "./orbit";
import { markerOpacity } from "./markers";
import { buildFigure, buildParts, type PrintJob } from "./printer-scene";
import { FpsMeter, shouldRenderFrame } from "./throttle";
import { averageColor, drawShow, TV_SHOWS } from "./tv-shows";
import { CAMERA_TV_ID } from "./tv-camera";
import { REAL_TV_ID } from "./tv-media";
import { createLiveEvent, type LiveEffect } from "./live-events";
import { pickEntity, type DrawnThing } from "./picking";
import { ResidentsLayer, type ResidentCommand } from "./residents-scene";
import type { Resident, Spot } from "./residents";
import { createSeasonDecor, type SeasonDecor } from "./season-scene";
import type { Season } from "./season";
import type { LiveEvent } from "./live-mode";
import { frameFor, type FrameInsets } from "./frame";
import { topDistance, topFov } from "./top-view";
import { ALERT_EVERY_MS, ALERT_PULSE_MS, pulseLevel } from "./rain-alert";
import type { OpeningRef } from "./devices";

/** scratch: the fill colour of a dark room (setFill) */
const FILL_COOL = new Color();
import { FIGURES } from "./printer";
import { motionAt, revealHeight, PRINT_SECONDS } from "./printer";
import { flyDuration, shotPose, swayEnvelope, swayOffset, viewFrame, type CameraPose, type ShotInput, type Vec3 } from "./camera-path";
import { createAmbienceEffect, type AmbienceEffect, type SceneAmbienceKey } from "./ambience-scene";
import { lightDecals, type WallName } from "./wall-light";

type Surface = WallName | "ceiling";
import { contactShadows, faceShade, lampShadows } from "./shading";
import { clockGeometry, clockTexture, drawClock, imageGeometry, paint, partGeometry } from "./part-geometry";
import type { ResolvedPart } from "./elements";
import { seeded } from "./rain-glass";
import { byLuminance, lightOutput, outputFromPerceived, type LightOutput } from "./brightness";
import { desaturate, type DisplayColor } from "./color";
import { sampleFade, startFade, type Fade } from "./light-fade";
import { TILE_DEFAULTS, type Box, type Finish, type Opening, type RoomSpec } from "./room";
import { isFaint, type PresenceSensor, type ZoneStatus } from "./presence";
import { gameBoxes, gameLabels } from "./shelf";
import { wallBoxes, wallStubs } from "./wall-stubs";
import type { LightConfig, LightKind, RoomPosition } from "./types";
import { LONG_PRESS_MS } from "./menu-config";
import { classifyDrag } from "./gestures";
import { surfacePoint, type Surface as SunSurface, type SunPatch } from "./sun-patch";
import type { WindowGlow } from "./window-light";
import { BOUNCE_MS, bounceScale, hullScale, PULSE_MS, pulseFrame } from "./feedback";
import { DeviceLayer } from "./device-scene";
import { PixelPass } from "./pixel-pass";
import { BlueprintStyle } from "./blueprint-scene";
import type { DeviceConfig, DeviceVisual } from "./devices";

const T = 0.1; // wall thickness
/** the orbit's lowest polar angle (rad): never quite straight down in 3D */
const MIN_POLAR = 0.12;
/** how near the orbit's centre a pinch or the wheel goes (m) */
const ROOM_MIN = 0.9;
/** saved views, the roulette's table and the lights brought into frame stay at least this far (m), whatever a pinch may do */
const VIEW_MIN = 3;
const NEAR = 0.1;
/** «Ver de cerca»: the near plane, and how far up the camera starts (rad) */
const CLOSE_NEAR = 0.02;
const CLOSE_EL = 0.2;
/** flatter than this (m) a piece on the floor is not in the camera's way */
const FLAT = 0.06;
/** experimental pixel style: thin poles and rods get at least this much thicker, so they survive the low resolution */
const PIXEL_THIN = 2.4;

/** Room coordinates (x east, y south, z up) to world (x right, y up, z towards the viewer), for a room size. */
export type WorldOf = (x: number, y: number, z: number) => Vector3;
export const worldOf =
  (room: RoomSpec): WorldOf =>
  (x, y, z) =>
    new Vector3(x - room.size.length / 2, z, y - room.size.depth / 2);

/** 3D printer gantry offset at rest: no offset */
const PRINTER_HOME_DELTA = 0;

const FINISH: Record<Finish, number> = {
  wood: 0x8a6a4a,
  dark: 0x4a3b31,
  white: 0xdcd8d0,
  sofa: 0x6f6a66,
  metal: 0x8f8b85,
  tv: 0x0c0c0e,
  water: 0x7fb3d5,
  rug: 0x9c8f80,
  oak: 0xb08a5c,
  walnut: 0x5e4433,
  light: 0xb39b7f,
  alu: 0xb7bbc1,
  plate: 0x8f9088,
  plant: 0x56703f,
  bloom: 0xd2652d,
};

/** How far (in linear light) a lamp's color on walls and floor moves to grey (point light, wall decals, floor pools): ~10–13 % less saturation on screen. */
const SURFACE_DESAT = 0.3;
/** The bright light's sun patches lean to this gold (sRGB 0..255). */
const BRIGHT_SUN = [255, 194, 118];
/** Extra glow of a lit lamp's shade, so the source still reads as the brightest, purest thing of its color. */
const SHADE_GLOW = 1.3;

/** Per-kind tuning: light intensity at full brightness, glow sprite size and pool size (m). */
const KIND: Record<LightKind, { power: number; glow: number; pool: number }> = {
  sconce: { power: 5, glow: 0.6, pool: 1.4 },
  ceiling: { power: 9, glow: 1.2, pool: 2.6 },
  strip: { power: 3.5, glow: 0.9, pool: 1.6 },
  bar: { power: 5, glow: 1.1, pool: 1.8 },
  cube: { power: 3, glow: 0.7, pool: 1.2 },
  ufo: { power: 6, glow: 1.0, pool: 2.2 },
  pedestal: { power: 6, glow: 1.0, pool: 2.0 },
  bulb: { power: 4, glow: 0.8, pool: 1.6 },
  beam: { power: 2.5, glow: 0.5, pool: 0.9 },
  pendant: { power: 7, glow: 1.0, pool: 2.2 },
};

/** Soft radial falloff (gaussian-like, many stops) so halos and decals never show a ring. */
function radialTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let k = 0; k <= 16; k++) {
    const x = k / 16;
    const a = Math.exp(-x * x * 4.5) * (1 - x * x * x);
    grad.addColorStop(x, `rgba(255,255,255,${a.toFixed(4)})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Dark reddish mosaic parquet: 4-strip blocks alternating direction (basket weave), varied tones. */
function floorTexture(): Texture {
  const S = 512;
  const B = 64; // block size in px; 4 strips of 16 px
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const rng = seeded(9);
  for (let by = 0; by < S / B; by++) {
    for (let bx = 0; bx < S / B; bx++) {
      const horizontal = (bx + by) % 2 === 0;
      for (let k = 0; k < 4; k++) {
        const v = 0.82 + rng() * 0.3; // tone variation per strip
        const r = Math.round(0x6b * v);
        const gg = Math.round(0x40 * v);
        const b = Math.round(0x30 * v);
        g.fillStyle = `rgb(${r},${gg},${b})`;
        const [x, y, w, h] = horizontal ? [bx * B, by * B + k * 16, B, 16] : [bx * B + k * 16, by * B, 16, B];
        g.fillRect(x, y, w, h);
        // grain streaks along the strip
        g.fillStyle = "rgba(30,14,8,0.18)";
        for (let n = 0; n < 3; n++) {
          const o = 2 + rng() * 12;
          if (horizontal) g.fillRect(x, y + o, w, 0.8);
          else g.fillRect(x + o, y, 0.8, h);
        }
        // joint
        g.fillStyle = "rgba(20,10,6,0.55)";
        if (horizontal) g.fillRect(x, y, w, 1);
        else g.fillRect(x, y, 1, h);
      }
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Tiles per side of the tile texture (so each tile can vary a little). */
export const TILES_PER_TEXTURE = 4;

/** Square ceramic tiles of `color` with light grout lines and a slight tone variation per tile. */
function tileTexture(color: string, grout?: string): Texture {
  const S = 512;
  const B = S / TILES_PER_TEXTURE;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const rng = seeded(7);
  const [r, gg, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  for (let ty = 0; ty < TILES_PER_TEXTURE; ty++) {
    for (let tx = 0; tx < TILES_PER_TEXTURE; tx++) {
      const v = 0.94 + rng() * 0.1;
      g.fillStyle = `rgb(${Math.min(255, Math.round(r * v))},${Math.min(255, Math.round(gg * v))},${Math.min(255, Math.round(b * v))})`;
      g.fillRect(tx * B, ty * B, B, B);
      // a soft sheen across the glaze
      g.fillStyle = "rgba(255,255,255,0.05)";
      g.fillRect(tx * B + B * 0.15, ty * B + B * 0.1, B * 0.5, B * 0.35);
    }
  }
  if (grout) {
    // thin joints of their own colour
    g.fillStyle = grout;
    for (let k = 0; k < TILES_PER_TEXTURE; k++) {
      g.fillRect(k * B, 0, 2, S);
      g.fillRect(0, k * B, S, 2);
    }
  } else {
    // grout: lighter than the tile, darker at its edge
    g.fillStyle = "rgba(235,228,214,0.9)";
    for (let k = 0; k < TILES_PER_TEXTURE; k++) {
      g.fillRect(k * B, 0, 3, S);
      g.fillRect(0, k * B, S, 3);
    }
    g.fillStyle = "rgba(60,45,30,0.25)";
    for (let k = 0; k < TILES_PER_TEXTURE; k++) {
      g.fillRect(k * B + 3, 0, 1, S);
      g.fillRect(0, k * B + 3, S, 1);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Upward fan for wall washes: bright at the bottom center, widening and fading upwards. */
function fanTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  for (let k = 0; k < 12; k++) {
    const spread = (0.9 - k * 0.05) * (Math.PI / 2); // half-angle from vertical
    const r = 128 - k * 6;
    const grad = g.createRadialGradient(64, 128, 0, 64, 128, r);
    grad.addColorStop(0, "rgba(255,255,255,0.12)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(64, 128);
    g.arc(64, 128, r, -Math.PI / 2 - spread, -Math.PI / 2 + spread);
    g.closePath();
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Thin soft ring (white, alpha) for the «changed from outside» pulse. */
function ringTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 40, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.95)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Sunlight patch: flat white with softly fading edges (the window's projection, uv 0..1). */
function sunTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  for (let k = 0; k < 8; k++) {
    g.fillStyle = "rgba(255,255,255,0.16)";
    g.fillRect(k * 1.2, k * 1.2, 64 - k * 2.4, 64 - k * 2.4);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** how strongly the window daylight adds (× each window's strength); tuned on the dark day stage, lamps on and off */
const GLOW_OPACITY = 0.38;

/**
 * Window daylight: brightest along the wall (v = 1) and fading into the room (v = 0) and towards both sides
 * (u = 0, 1). Per pixel, so the two fades multiply (a canvas gradient cannot).
 */
function skyTexture(): Texture {
  const W = 64;
  const H = 64;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(W, H);
  const smooth = (x: number) => x * x * (3 - 2 * x);
  for (let j = 0; j < H; j++) {
    // canvas row 0 is the texture's top (v = 1, the wall)
    const v = 1 - j / (H - 1);
    const depth = Math.pow(v, 1.6);
    for (let i = 0; i < W; i++) {
      const u = i / (W - 1);
      const side = smooth(Math.min(1, Math.min(u, 1 - u) / 0.3));
      const a = depth * side;
      const o = (j * W + i) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Soft rectangle (alpha only) for contact shadows: dark in the middle, fading to the edges. */
function softRectTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  for (let k = 0; k < 16; k++) {
    g.fillStyle = "rgba(255,255,255,0.09)";
    g.beginPath();
    g.roundRect(2 + k * 1.5, 2 + k * 1.5, 60 - k * 3, 60 - k * 3, 10);
    g.fill();
  }
  return new CanvasTexture(c);
}

/** Zone highlight: soft rounded fill that fades out at the edges (no bright rim, so it never reads as a light). */
function zoneTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  for (let k = 0; k < 14; k++) {
    g.fillStyle = `rgba(255,255,255,${0.09})`;
    g.beginPath();
    g.roundRect(4 + k * 2, 4 + k * 2, 120 - k * 4, 120 - k * 4, 22);
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Box in room coordinates as a geometry already translated to world space. */
function boxGeo([x0, x1, y0, y1, z0, z1]: Box, toWorld: WorldOf): BufferGeometry {
  const g = new BoxGeometry(Math.max(x1 - x0, 0.001), Math.max(z1 - z0, 0.001), Math.max(y1 - y0, 0.001));
  const c = toWorld((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  g.translate(c.x, c.y, c.z);
  return g;
}

interface WallRig {
  name: Surface;
  /** Outward normal in world space; the wall fades when the camera is on this side of it. */
  normal: Vector3;
  plane: number; // world coordinate of the inner face along the normal axis
  axis: "x" | "y" | "z";
  mats: { m: Material & { opacity: number }; base: number }[];
  fade: number;
  /** fade when the camera is outside (walls keep a ghost; the ceiling disappears) */
  outsideFade?: number;
  /** meshes hidden entirely once fully faded */
  meshes?: Mesh[];
}

interface LightRig {
  cfg: LightConfig;
  group: Group;
  point: PointLight;
  shades: MeshStandardMaterial[];
  shadeBase: Color;
  /** wide, faint halo */
  glow: Sprite;
  /** small hot core (not tone mapped) */
  core: Sprite;
  pools: Mesh[];
  hit: Mesh;
  anchor: Vector3;
  /** the fixture's own meshes (outlined when selected); `shadeMeshes`: the glowing part (it bounces on a tap) */
  parts: Mesh[];
  shadeMeshes: Mesh[];
  /** fixture body hidden when per-LED segments are shown */
  body?: Mesh;
  leds?: InstancedMesh;
  ledCount: number;
  lit: boolean;
  /** `xmas.halos` while the music plays: the halo's opacity is multiplied by this (1 = untouched) */
  pulseK?: number;
  /** light intensity at 100 % */
  max: number;
  perceived: number;
  available: boolean;
  /** last color/output applied (to color wall decals created later) */
  color: Color;
  /** that color as it reaches walls and floor (a little less saturated, see SURFACE_DESAT) */
  surface: Color;
  out?: LightOutput;
  /** "Luz en paredes" decals of this light (only while the option is on) */
  decals?: { mesh: Mesh; strength: number }[];
  /** color currently drawn and the fade towards the latest state, if one is running */
  shown?: DisplayColor;
  /** latest real state, and a display-only color shown instead of it (printer show) */
  real?: DisplayColor;
  override?: DisplayColor;
  fade?: Fade;
  gamma?: number;
}

interface SensorRig {
  id: string;
  anchor: Vector3;
  zones: Map<string, Mesh>;
}

export interface MarkerPosition {
  entity: string;
  x: number;
  y: number;
  visible: boolean;
  /** 0..1 proximity fade (see markers.ts); zone labels are always 1 */
  opacity: number;
}

/** Shift, ⌘ or Ctrl held on a click: add the lamp to a multiple selection. */
const multiKey = (e: MouseEvent) => e.shiftKey || e.metaKey || e.ctrlKey;

export class SalonScene {
  readonly canvas: HTMLCanvasElement;
  /** A tap on a fixture (a light's entity, "tv" or "printer"); `long`: pressed and held (LONG_PRESS_MS) without moving. */
  onPick?: (entity: string, long: boolean, multi?: boolean) => void;
  /** Called first on every tap (client px); returning true consumes it (the editor's "Ubicar" mode). */
  onTap?: (clientX: number, clientY: number) => boolean;
  /** a tap that landed on nothing tappable (the floor, a wall, outside the room) */
  onEmptyTap?: () => void;
  /** Whether a vertical drag on this lamp sets its brightness now (a light that has it; not while placing…). */
  dragTarget?: (entity: string) => boolean;
  /** A lamp's brightness drag: `dy` px from where it went down (down positive), `x`/`y` in the stage. */
  onDragBrightness?: (entity: string, phase: "start" | "move" | "end", dy: number) => void;
  /** Called after each rendered frame with projected marker positions (CSS px). */
  onFrame?: (markers: MarkerPosition[]) => void;
  /**
   * Called right after each render, in the same task (the WebGL buffer still holds the frame, so it can be drawn
   * onto another canvas without preserveDrawingBuffer): «Grabar video» composites its frames here.
   */
  onRendered?: (canvas: HTMLCanvasElement) => void;
  /** the time every animation of the loop reads (performance.now() unless set: the video mode drives it, see setClock) */
  private clock?: () => number;
  private now(): number {
    return this.clock ? this.clock() : performance.now();
  }
  /** «Grabar video»: render every frame while it records (the only exception to render on demand) */
  private continuous = false;

  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  private controls: OrbitControls;
  private walls: WallRig[] = [];
  private rigs = new Map<string, LightRig>();
  private sensors: SensorRig[] = [];
  private sensorGroup?: Group;
  private zoneAnchors = new Map<string, Vector3>();
  private zonesShown = true;
  private zoneOn = new Set<string>();
  private hemi!: HemisphereLight;
  private autoRotate = false;
  private resumeTimer?: ReturnType<typeof setTimeout>;
  /** Called when the user starts dragging/zooming (stops tours). */
  onUserInteract?: () => void;
  /** reframing around the card's open panels: current and wanted view offset (px) and zoom */
  private frame = { x: 0, y: 0, zoom: 1 };
  private frameTo = { x: 0, y: 0, zoom: 1 };
  private frameFrom?: { x: number; y: number; zoom: number; start: number };
  private frameInsets: FrameInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** the camera left its home framing, or came back to it (the card's «Centrar» button) */
  onAwayChange?: (away: boolean) => void;
  private away = false;
  private glowTex = radialTexture();
  private floorTex: Texture;
  private zoneTex = zoneTexture();
  private aoTex = softRectTexture();
  private raycaster = new Raycaster();
  private raf = 0;
  private dirty = true;
  private visible = true;
  private disposed = false;
  private width = 1;
  private height = 1;
  private tween: { from: Vector3; to: Vector3; tFrom: Vector3; tTo: Vector3; start: number; ms?: number; fovFrom?: number; fovTo?: number } | null = null;
  /** view_mode: top (see top-view.ts): straight down over the room's centre, no orbit; zoom and pan stay */
  private top = false;
  private readonly topTarget = new Vector3(0, 0, 0);
  /** «Abierta y está lloviendo»: an amber frame and floor glow on each opening; a pulse every few seconds or steady */
  private alerts?: { group: Group; mats: { m: MeshBasicMaterial; base: number }[]; key: string; motion: "pulse" | "steady"; timer?: ReturnType<typeof setInterval>; pulse: number };
  /** Consumo: a ring on the floor under each drawing device, by entity */
  private powerRings = new Map<string, Mesh>();
  private powerGeo?: RingGeometry;
  /** Temperatura por zona: one canvas texture on a floor-sized plane */
  private tempField?: { mesh: Mesh; canvas: HTMLCanvasElement; tex: CanvasTexture };
  /** where the 3D view was when the top view started (it goes back there) */
  private topSaved?: { pos: Vector3; target: Vector3; moved: boolean };
  private down: { x: number; y: number; t: number } | null = null;
  /** a press on a draggable lamp, until it is a tap, a long press, a brightness drag or handed to the orbit */
  private gesture: { id: number; entity: string; x: number; y: number; t: number; type: string; kind: "pending" | "brightness" | "held"; timer?: ReturnType<typeof setTimeout> } | null = null;
  /** a pointerdown the scene replays for OrbitControls (a sideways drag that began on a lamp) */
  private replaying = false;
  private holdTimer?: ReturnType<typeof setTimeout>;
  private userMoved = false;
  /** 3D printer moving parts (bed on Y, toolhead on X, X beam on Z), as separate meshes */
  private printerParts?: { bed: Mesh; head: Mesh; beam: Mesh };
  /** "Impresora" show in progress (display only) */
  private print?: { job: PrintJob; id: string; start: number; last: number; reduced: boolean; saved: { pos: Vector3; target: Vector3 }; camera: boolean };
  /** "Modo vivo" event in progress (display only); fades out (shrinks) when it ends */
  /** running "Modo vivo" event; `tv`: the TV screen it turned on (stopped with it only if still the same one) */
  private live?: { id: string; effect: LiveEffect | null; start: number; last: number; fadeFrom?: number; tv?: object };
  /** TV show on the 3D TV (display only): screen canvas, spill decals, timing */
  private tv?: {
    id: string;
    canvas: HTMLCanvasElement;
    small: HTMLCanvasElement;
    tex: CanvasTexture;
    /** pixel style: the picture as a 16 × 9 mosaic (text would be unreadable at that resolution) */
    mini?: { canvas: HTMLCanvasElement; tex: CanvasTexture };
    screen: Mesh;
    spill: Mesh[];
    start: number;
    last: number;
    frame: number;
    still: boolean;
    feed: boolean;
    fresh: boolean;
  };
  /** tap target over the 3D TV and its marker anchor (when the room has a TV) */
  private tvHit?: Mesh;
  /** tap target around the printer (when the room has one): opens its panel (figures to print in 3D) */
  private printerHit?: Mesh;
  private tvAnchor?: Vector3;
  /** average color of the TV picture (~every 150 ms while a show plays) */
  onTvColor?: (rgb: [number, number, number]) => void;
  /** called with the print progress (0..100, whole numbers) while it changes */
  onPrintProgress?: (pct: number) => void;
  /** "Vistas" move in progress (arc path, see camera-path.ts) */
  private view: { from: CameraPose; to: CameraPose; start: number; ms: number; reduced: boolean; sway: boolean } | null = null;
  /** «Ver de cerca» (close-up.ts): the resident the camera follows, and all there is to put back afterwards */
  private close?: {
    id: string;
    phase: "in" | "on" | "out";
    cam: CloseCamera;
    env: CloseEnv;
    /** the viewer's own angle and distance (fingers, mouse), before walls and furniture have their say */
    want: Orbit;
    /** the camera's pose now, and the one it comes from */
    pose: CameraPose;
    from: CameraPose;
    start: number;
    ms: number;
    last?: number;
    reduced: boolean;
    sharp: Sharpness;
    saved: { pos: Vector3; target: Vector3; moved: boolean; top: boolean; fov: number; topSaved?: { pos: Vector3; target: Vector3; moved: boolean } };
  };
  private softAt = 0;
  private softStill = false;
  /** the camera is not beside a resident any more (asked to, or because something else took it) */
  onCloseEnd?: () => void;
  private coarse = false;
  private saving = false;
  private lastTick?: number;
  /** "Modo ahorro": fps cap for every animation of this loop, and the device pixel ratio to restore */
  private fpsCap: number | null = null;
  private lastFrame = -Infinity;
  private basePixelRatio = 1;
  private meter = new FpsMeter();
  /** experimental_style: pixel (see pixel-pass.ts); undefined: the normal look, nothing allocated */
  private pixel?: PixelPass;
  /** style: blueprint (see blueprint-scene.ts): built the first time it is shown, kept for the next toggles */
  private blueprint?: BlueprintStyle;
  private blueprintOn = false;
  /** draw calls and triangles of the last scene render (renderer.info resets on every render) */
  private lastStats = { calls: 0, triangles: 0 };
  /** idle handheld sway after a "Vistas" move; ends by itself or on user input */
  private sway: { start: number; last: number; pos: Vector3; target: Vector3 } | null = null;
  /** field of view for the current aspect ratio (moves widen it temporarily) */
  private baseFov = 40;
  /** enabled "Ambiente" effects; absent = not allocated at all */
  private ambience = new Map<SceneAmbienceKey, AmbienceEffect>();
  private ambienceMotion = true;
  private ambienceLast = 0;
  /** wall light: shared decal texture/geometry and one group per wall */
  private wallLight?: { tex: Texture; fan: Texture; geo: PlaneGeometry; groups: Map<Surface, Group> };

  /** pets living in the room (residents:); absent = none */
  private residents?: ResidentsLayer;
  /** decorative motion on (not Modo ahorro, no reduced motion): animated residents fidget and breathe */
  private residentMotion = true;
  /** seasonal decoration on the table (static) */
  private decor?: { season: Season; d: SeasonDecor };
  /** the roulette's winner: a pawn of its colour on the table (static) */
  private pawn?: { group: Group; dispose(): void };

  /** each opening's fill (door, glass) and decorative curtains, by `${wall}:${index in the room's list}` */
  private openingParts = new Map<string, { fill: Mesh; curtains: Mesh[]; stub?: Mesh }>();
  /** blinds, doors and windows that open, climate units, fans and switches (stage 3) */
  private devices!: DeviceLayer;

  /** merged furniture meshes, for "Ubicar" taps that land on a table or a shelf */
  private furnitureMeshes: Mesh[] = [];
  /** pieces hung on a wall (`wall:`): their meshes and materials join the wall's fade once the walls exist */
  private wallPieces: { wall: WallName; meshes: Mesh[] }[] = [];
  /** live clocks (clock parts): redrawn every half minute */
  private clocks: CanvasTexture[] = [];
  private clockTimer?: ReturnType<typeof setInterval>;
  /** the bright light's sun (room.light: bright) */
  private sunLight?: DirectionalLight;
  private readonly bright: boolean;
  /** window glass materials (the bright light tints them by day and by night) */
  private glassMats: MeshStandardMaterial[] = [];

  /**
   * `room.light: bright`: an even, warm hemisphere light (strong by day, a dim blue by night), a sun by day and
   * pale sky-blue window glass (dark blue at night), like a bright illustration; the lamps add their glow on top.
   */
  private applyBright() {
    const night = !this.day;
    this.hemi.intensity = night ? 0.55 : 1.6;
    // by day a warm cream light (a touch warmer than white daylight) and a sun of the same tone
    this.hemi.color.set(night ? 0x9fb0d8 : 0xffefdc);
    this.hemi.groundColor.set(0x6b5640);
    if (this.sunLight) {
      this.sunLight.intensity = night ? 0 : 0.9;
      this.sunLight.color.set(0xfff1e0);
    }
    // like a sheet of tinted glass drawn without light: the same pale sky by day, deep blue at night
    // (and the panes of the windows a sensor or a blind draws, so they read the same as the others)
    const twins = this.surfaces.filter((x) => x.lam && this.glassMats.includes(x.std)).map((x) => x.lam!);
    for (const m of [...this.glassMats, ...twins, ...(this.devices?.glass ?? [])]) {
      m.color.set(0x000000);
      m.emissive.set(night ? 0x22324a : 0xcfe3ef);
    }
    this.requestRender();
  }
  /** the room this scene draws, its size and the room -> world mapping */
  readonly room: RoomSpec;
  private readonly L: number;
  private readonly D: number;
  private readonly H: number;
  private readonly w: WorldOf;
  private readonly homeTarget: Vector3;
  private readonly homeDirWide: Vector3;
  private readonly homeDirTall: Vector3;

  constructor(container: HTMLElement, room: RoomSpec, opts: { preserveDrawingBuffer?: boolean } = {}) {
    this.room = room;
    this.floorTex = room.floor?.style === "tiles" ? tileTexture(room.floor.color ?? TILE_DEFAULTS.color, room.floor.grout) : floorTexture();
    this.L = room.size.length;
    this.D = room.size.depth;
    this.H = room.size.height;
    this.w = worldOf(room);
    this.homeTarget = new Vector3(...room.camera.target);
    this.homeDirWide = new Vector3(...room.camera.dirWide).normalize();
    this.homeDirTall = new Vector3(...room.camera.dirTall).normalize();
    if (room.tv) this.tvAnchor = this.w(...room.tv.marker);
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    // (the video mode keeps the drawing buffer, so a headless renderer's screenshot always finds the frame)
    this.renderer = new WebGLRenderer({ antialias: !coarse, alpha: true, powerPreference: "default", preserveDrawingBuffer: !!opts.preserveDrawingBuffer });
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
    this.coarse = coarse;
    this.renderer.setPixelRatio(this.basePixelRatio);
    // a bright room is drawn plain (no tone mapping): its colours come out as written, like a drawing
    this.renderer.toneMapping = room.light === "bright" ? NoToneMapping : NeutralToneMapping;
    this.renderer.toneMappingExposure = room.light === "bright" ? 1 : 1.05;
    this.renderer.shadowMap.enabled = false; // no shadow maps: glows and light pools fake the look cheaply
    this.canvas = this.renderer.domElement;
    this.canvas.style.display = "block";
    this.canvas.style.touchAction = "none";
    container.appendChild(this.canvas);

    this.camera = new PerspectiveCamera(42, 1, NEAR, 60);
    this.camera.position.copy(this.homePosition());

    // before OrbitControls: a press on a lamp is held back until it is clearly a brightness drag or an orbit
    this.canvas.addEventListener("pointerdown", this.onGestureDown, { capture: true });
    this.canvas.addEventListener("pointermove", this.onGestureMove, { capture: true });
    this.canvas.addEventListener("pointerup", this.onGestureUp, { capture: true });
    this.canvas.addEventListener("pointercancel", this.onGestureCancel, { capture: true });
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.copy(this.homeTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = ROOM_MIN;
    this.controls.maxDistance = 13;
    // a pinch (or the wheel) goes to what is under it, not to the middle of the room
    this.controls.zoomToCursor = true;
    this.controls.minPolarAngle = MIN_POLAR;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener("start", () => {
      this.userMoved = true;
      this.tween = null;
      this.stopView();
      this.onUserInteract?.();
      if (this.autoRotate) {
        this.controls.autoRotate = false;
        clearTimeout(this.resumeTimer);
      }
    });
    this.controls.addEventListener("end", () => {
      if (!this.autoRotate) return;
      clearTimeout(this.resumeTimer);
      this.resumeTimer = setTimeout(() => {
        if (!this.autoRotate) return;
        this.controls.autoRotate = true;
        this.requestRender();
      }, 4000);
    });
    this.controls.addEventListener("change", () => {
      this.clampTarget();
      this.requestRender();
    });
    this.controls.update();

    // dim ambient so low brightness settings still read against the room
    // neutral-cool sky, warm ground: unlit rooms stay legible without a blue cast
    this.hemi = new HemisphereLight(FILL_COLORS.day.sky, FILL_COLORS.day.ground, 0.6);
    this.scene.add(this.hemi);
    this.bright = room.light === "bright";
    if (this.bright) {
      this.sunLight = new DirectionalLight(0xffffff, 0.9);
      this.sunLight.position.set(-4, 8, -6);
      this.scene.add(this.sunLight);
    }
    this.buildRoom();
    if (this.bright) {
      this.setLambert(true);
      this.applyBright();
    }
    this.devices = new DeviceLayer(this.scene, room, this.w, this.glowTex, this.openingParts);
    this.setWallLight(true);

    this.canvas.addEventListener("pointerdown", this.onDown);
    this.canvas.addEventListener("pointerup", this.onUp);
    this.canvas.addEventListener("pointermove", this.onMove);
    this.canvas.addEventListener("pointercancel", this.onCancel);
  }

  // ---------- public API ----------

  setLights(lights: LightConfig[]) {
    const selected = this.outline?.entity ?? null;
    const outlineColor = this.outline?.mat.color.clone();
    this.setSelected(null);
    this.clearBursts();
    this.buildLampShadows(lights);
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.group);
      disposeTree(rig.group);
      this.removeDecals(rig);
    }
    this.rigs.clear();
    for (const cfg of lights) {
      const rig = this.buildRig(cfg);
      this.rigs.set(cfg.entity, rig);
      this.scene.add(rig.group);
      this.addDecals(rig);
      if (cfg.leds) this.setAddressable(cfg.entity, segmentsFor(cfg.leds));
    }
    if (selected) this.setSelected(selected, outlineColor);
    this.restoreMulti();
    this.requestRender();
  }

  /** A multiple selection's outlines again, on the lamps as they are now built. */
  private restoreMulti() {
    const m = this.multi;
    if (!m) return;
    const color = m.mat.color.clone();
    this.multi = { ...m, entities: [] }; // forces a rebuild
    for (const h of m.hulls) h.removeFromParent();
    this.setMultiSelected(m.entities, color);
  }

  /** The stage 3 devices (built once per config; their state comes through updateDevice). */
  setDevices(devices: DeviceConfig[]) {
    const selected = this.outline?.entity ?? null;
    const outlineColor = this.outline?.mat.color.clone();
    this.setSelected(null);
    this.devices.setDevices(devices);
    if (this.bright) this.applyBright();
    if (selected) this.setSelected(selected, outlineColor);
    this.requestRender();
  }

  /** The windows tapped for their own panel (windows.ts ids; with a contact sensor, the sensor's id). */
  setWindows(list: readonly { id: string; wall: WallName; index: number }[]) {
    this.devices.setWindows(list);
  }

  /** A device's state; `animate`: it moves there (a blind, a door) or its fan spins a burst, else it snaps. */
  updateDevice(entity: string, visual: DeviceVisual, animate: boolean) {
    if (this.devices.update(entity, visual, animate)) this.requestRender();
  }

  /** The fan whose panel is open spins while on (motion allowed); undefined: none. */
  setDeviceSpin(entity: string | undefined) {
    if (this.devices.setSpinning(entity)) this.requestRender();
  }

  /** Device motion: fans spin only with `spin` (no Modo ahorro, no reduced motion); blinds and doors move with `move`. */
  setDeviceMotion(spin: boolean, move: boolean) {
    this.devices.setMotion(spin, move);
    this.residentMotion = spin && move;
    this.residents?.setMotion(this.residentMotion);
    this.requestRender();
  }

  /**
   * Applies a light's live color/brightness, fading from what is shown over `fadeMs` (the transition
   * HA was asked for; 0 snaps). Light count stays constant (no shader recompiles).
   */
  updateLight(entity: string, color: DisplayColor, available: boolean, gamma?: number, fadeMs = 0) {
    const rig = this.rigs.get(entity);
    if (!rig) return;
    rig.available = available;
    rig.gamma = gamma;
    rig.real = color;
    if (rig.override) return; // shown again when the override ends
    if (fadeMs > 0 && rig.shown && available) {
      rig.fade = startFade(rig.shown, color, this.now(), fadeMs);
    } else {
      rig.fade = undefined;
      this.applyColor(rig, color);
    }
    this.requestRender();
  }

  // ---------- Christmas pulse (xmas.music playing, see pulse.ts) ----------

  private pulseHalos: string[] = [];
  private pulseEnergy = 0.5;
  private pulseStep = -1;

  /**
   * The Christmas lights (tree, eaves, window) and the `halos` lights pulse with the music: "live" from the beat
   * energy (setPulseEnergy), "fast" a quicker twinkle, "off" back to the normal one. At most 20 redraws a second.
   */
  setXmasPulse(mode: PulseMode, halos: string[] = []) {
    const before = this.devices.pulsing;
    const changed = this.devices.setPulse(mode);
    const same = halos.length === this.pulseHalos.length && halos.every((h, i) => h === this.pulseHalos[i]);
    if (!changed && same) return;
    // halos no longer pulsing: back to their own glow
    for (const id of this.pulseHalos) {
      const rig = this.rigs.get(id);
      if (rig && (mode === "off" || !halos.includes(id))) {
        rig.pulseK = undefined;
        if (rig.shown) this.applyColor(rig, rig.shown);
      }
    }
    this.pulseHalos = mode === "off" ? [] : [...halos];
    this.pulseStep = -1;
    if (changed || before !== mode) this.requestRender();
    this.schedule();
  }

  private sleigh?: SleighLayer;
  /** the sleigh's shaders are compiled (once, after the preload) */
  private sleighWarm = false;

  /** `xmas.moment`: the sleigh crosses over the roof (SLEIGH_MS); `still` (reduced motion, Modo ahorro): it hovers. */
  flySleigh(still: boolean) {
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const minSide = typeof screen === "undefined" ? 1000 : Math.min(screen.width, screen.height);
    this.sleigh ??= new SleighLayer(this.scene, this.glowTex, { length: this.L, depth: this.D, height: this.H }, { coarse, minSide }, () => this.requestRender());
    this.camera.updateMatrixWorld();
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const p = this.camera.position;
    const t = this.controls.target;
    const top = this.devices.treeTop();
    this.sleigh.fly(this.now(), still, { camera: [p.x, p.y, p.z], target: [t.x, t.y, t.z], right: [right.x, right.y, right.z], fov: this.camera.fov, aspect: this.camera.aspect }, top && [top.x, top.y, top.z], this.devices.throwSpot());
    this.requestRender();
    this.schedule();
  }

  /** The sleigh in flight (debug, read by the harness). */
  get sleighFlying(): boolean {
    return !!this.sleigh?.flying;
  }

  /** The sleigh's 3D model is the one flying, not the box fallback (debug, read by the harness). */
  get sleighModel(): boolean {
    return !!this.sleigh?.usingModel;
  }

  /** Fetches the sleigh's model ahead (the countdown's last hour), so every screen starts together. */
  preloadSleigh() {
    void preloadSleighModel().then((m) => {
      if (!m || this.disposed || this.sleighWarm) return;
      this.sleighWarm = true;
      const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
      const minSide = typeof screen === "undefined" ? 1000 : Math.min(screen.width, screen.height);
      this.sleigh ??= new SleighLayer(this.scene, this.glowTex, { length: this.L, depth: this.D, height: this.H }, { coarse, minSide }, () => this.requestRender());
      this.sleigh.warm(() => this.renderer.compile(this.scene, this.camera));
    });
  }

  /** The latest beat energy (0..1) for the "live" pulse. */
  setPulseEnergy(e: number) {
    this.pulseEnergy = e;
    this.devices.setPulseEnergy(e);
  }

  /** Re-tints the pulsing halos once per BEAT_MS step; true when something changed. */
  private updatePulseHalos(now: number): boolean {
    const mode = this.devices.pulsing;
    if (mode === "off" || !this.pulseHalos.length) return false;
    const step = Math.floor(now / BEAT_MS);
    if (step === this.pulseStep) return false;
    this.pulseStep = step;
    const k = haloScale(mode, now / 1000, this.pulseEnergy);
    let drew = false;
    for (const id of this.pulseHalos) {
      const rig = this.rigs.get(id);
      if (!rig?.shown || !rig.lit) continue;
      rig.pulseK = k;
      this.applyColor(rig, rig.shown);
      drew = true;
    }
    return drew;
  }

  /** some light changed: effects that reflect lights (rain on glass) are updated on the next frame */
  private lightsDirty = true;

  private applyColor(rig: LightRig, color: DisplayColor) {
    rig.shown = color;
    const c = new Color().setRGB(color.rgb[0] / 255, color.rgb[1] / 255, color.rgb[2] / 255, SRGBColorSpace);
    rig.lit = color.lit;
    // HA brightness -> physical light output (brightness^gamma) and perceived level, see brightness.ts
    // luminance-aware: a saturated blue lights the room less than white at the same brightness
    const out = byLuminance(lightOutput({ lit: color.lit, brightness: color.lit ? color.level * 255 : 0, max: rig.max, gamma: rig.gamma }), color.rgb);
    rig.perceived = out.perceived;
    this.tint(rig, c, out);
  }

  /** Advances running light fades (~30 fps). Returns whether to draw now and whether any is still running. */
  private fadeLast = 0;
  private updateFades(now: number): { draw: boolean; keep: boolean } {
    let keep = false;
    for (const rig of this.rigs.values()) if (rig.fade) keep = true;
    if (!keep) return { draw: false, keep: false };
    if (now - this.fadeLast < 33) return { draw: false, keep: true };
    this.fadeLast = now;
    keep = false;
    for (const rig of this.rigs.values()) {
      if (!rig.fade) continue;
      const { color, done } = sampleFade(rig.fade, now);
      if (done) rig.fade = undefined;
      else keep = true;
      this.applyColor(rig, color);
    }
    return { draw: true, keep };
  }

  /** Soft round contact shadows under the floor lamps: one merged mesh, rebuilt with the lights. */
  private lampAo?: Mesh;
  private buildLampShadows(lights: LightConfig[]) {
    if (this.lampAo) {
      this.scene.remove(this.lampAo);
      this.lampAo.geometry.dispose();
      (this.lampAo.material as Material).dispose();
      this.lampAo = undefined;
    }
    const discs = lampShadows(lights).map((d) => {
      const g = new PlaneGeometry(d.r * 2, d.r * 2);
      g.rotateX(-Math.PI / 2);
      const c = this.w(d.x, d.y, 0.005);
      g.translate(c.x, c.y, c.z);
      return g;
    });
    if (!discs.length) return;
    // black, with the halo texture's soft radial alpha
    this.lampAo = new Mesh(mergeGeometries(discs), new MeshBasicMaterial({ color: 0x000000, map: this.glowTex, transparent: true, opacity: 0.7, depthWrite: false }));
    this.lampAo.userData.blueprint = "hide"; // a drawing has no shadows
    discs.forEach((g) => g.dispose());
    this.scene.add(this.lampAo);
  }

  /** Shows `n` addressable segments on the fixture (0 removes them). */
  setAddressable(entity: string, n: number) {
    const rig = this.rigs.get(entity);
    if (!rig || rig.ledCount === n) return;
    if (rig.leds) {
      rig.group.remove(rig.leds);
      rig.leds.geometry.dispose();
      (rig.leds.material as Material).dispose();
      rig.leds.dispose();
      rig.leds = undefined;
    }
    rig.ledCount = n;
    if (rig.body) rig.body.visible = n === 0;
    if (n === 0) return this.requestRender();
    const [x, y, z] = rig.cfg.position;
    const vertical = rig.cfg.kind === "bar";
    const len = vertical ? 1.16 : rig.cfg.kind === "beam" ? 0.34 : 1.06;
    const seg = (len / n) * 0.82;
    const geo = vertical ? new BoxGeometry(0.07, seg, 0.07) : new BoxGeometry(seg, 0.025, 0.03);
    const mesh = new InstancedMesh(geo, new MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
    // the blueprint draws dark LEDs in its own blue, with edges (blueprint-scene.ts)
    mesh.material.userData.blueprint = "leds";
    const m = new Matrix4();
    const off = new Color(0x15161a);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const p = vertical ? this.w(x, y, 0.05 + u * len) : this.w(x - len / 2 + u * len, y - 0.02, z);
      m.makeTranslation(p.x, p.y, p.z);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, off);
    }
    rig.leds = mesh;
    rig.group.add(mesh);
    this.requestRender();
  }

  /**
   * Per-LED colors (n*3, 0..1, already including brightness). Updates the segments and tints the
   * point light, glow and light pools with the average color.
   */
  setPixels(entity: string, px: Float32Array) {
    const rig = this.rigs.get(entity);
    if (!rig?.leds) return;
    const n = rig.ledCount;
    const c = new Color();
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < n; i++) {
      const pr = px[i * 3];
      const pg = px[i * 3 + 1];
      const pb = px[i * 3 + 2];
      r += pr;
      g += pg;
      b += pb;
      // dark LEDs keep a faint body color so the bar stays readable
      c.setRGB(Math.max(pr, 0.06), Math.max(pg, 0.06), Math.max(pb, 0.065), SRGBColorSpace);
      rig.leds.setColorAt(i, c);
    }
    rig.leds.instanceColor!.needsUpdate = true;
    // pixels already carry the perceived brightness; the average drives the room light
    const peak = Math.max(r, g, b) / n;
    const avg = peak > 0 ? new Color().setRGB(r / n / peak, g / n / peak, b / n / peak, SRGBColorSpace) : new Color(0);
    const avgRgb: [number, number, number] = peak > 0 ? [(r / n / peak) * 255, (g / n / peak) * 255, (b / n / peak) * 255] : [0, 0, 0];
    this.tint(rig, avg, byLuminance(outputFromPerceived(rig.lit ? Math.min(1, peak * 1.6) : 0, rig.max), avgRgb));
    this.requestRender();
  }

  private tint(rig: LightRig, c: Color, o: LightOutput) {
    this.lightsDirty = true;
    const on = o.perceived > 0;
    rig.color.copy(c);
    // (the bright light keeps a lamp's own colour on the surfaces: greyed, a warm lamp over the daylight reads cold)
    const [sr, sg, sb] = desaturate([c.r, c.g, c.b], this.bright ? 0 : SURFACE_DESAT);
    rig.surface.setRGB(sr, sg, sb);
    rig.out = o;
    this.tintDecals(rig);
    rig.point.color.copy(rig.surface);
    rig.point.intensity = o.intensity;
    for (const m of rig.shades) {
      if (!rig.available) {
        m.color.set(0x55585e);
        m.emissive.setRGB(0, 0, 0);
      } else if (on) {
        m.color.copy(rig.shadeBase).lerp(c, 0.5 * o.perceived);
        m.emissive.copy(c);
        m.emissiveIntensity = o.emissive * SHADE_GLOW;
      } else {
        m.color.copy(rig.shadeBase);
        m.emissive.setRGB(0, 0, 0);
      }
    }
    // halo in two layers: a small hot core and a wide low-opacity falloff
    const glowMat = rig.glow.material as SpriteMaterial;
    glowMat.color.copy(c);
    glowMat.opacity = o.glowOpacity * 0.38 * (rig.pulseK ?? 1);
    rig.glow.scale.setScalar(KIND[rig.cfg.kind].glow * 1.5 * Math.max(o.glowScale, 0.01));
    rig.glow.visible = on;
    const coreMat = rig.core.material as SpriteMaterial;
    coreMat.color.copy(c);
    coreMat.opacity = Math.min(1, o.glowOpacity * 1.05 * Math.min(1.15, rig.pulseK ?? 1));
    rig.core.scale.setScalar(0.18 + 0.1 * o.glowScale);
    rig.core.visible = on;
    for (const p of rig.pools) {
      const pm = p.material as MeshBasicMaterial;
      pm.color.copy(rig.surface);
      pm.opacity = o.poolOpacity;
      p.visible = on;
    }
  }

  /** Presence sensors: a wall puck (marker anchor) and one floor highlight per zone. */
  setSensors(sensors: PresenceSensor[]) {
    for (const s of this.sensors) for (const z of s.zones.values()) {
      this.scene.remove(z);
      z.geometry.dispose();
      (z.material as Material).dispose();
    }
    if (this.sensorGroup) {
      this.scene.remove(this.sensorGroup);
      disposeTree(this.sensorGroup);
    }
    this.sensors = [];
    this.zoneAnchors.clear();
    this.zoneOn.clear();
    this.sensorGroup = new Group();
    const puckMat = new MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.5 });
    sensors.forEach((s, i) => {
      const [x, y, z] = s.position;
      const inward = y >= this.D - 0.05 ? new Vector3(0, 0, -1) : y <= 0.05 ? new Vector3(0, 0, 1) : x <= 0.05 ? new Vector3(1, 0, 0) : new Vector3(-1, 0, 0);
      const puck = new Mesh(new CylinderGeometry(0.045, 0.045, 0.03, 16), puckMat);
      puck.position.copy(this.w(x, y, z)).addScaledVector(inward, 0.02);
      puck.lookAt(puck.position.clone().add(inward));
      puck.rotateX(Math.PI / 2);
      this.sensorGroup!.add(puck);
      const zones = new Map<string, Mesh>();
      for (const zn of s.zones) {
        const [x0, x1, y0, y1] = zn.area;
        const plane = new Mesh(
          new PlaneGeometry(x1 - x0, y1 - y0),
          new MeshBasicMaterial({ map: this.zoneTex, color: 0x5fe3cf, transparent: true, opacity: isFaint(zn) ? 0.12 : 0.6, depthWrite: false }),
        );
        plane.rotation.x = -Math.PI / 2;
        plane.position.copy(this.w((x0 + x1) / 2, (y0 + y1) / 2, 0.02 + zones.size * 0.002));
        plane.visible = false;
        plane.renderOrder = 1;
        this.scene.add(plane);
        zones.set(zn.entity, plane);
        this.zoneAnchors.set(zn.entity, this.w((x0 + x1) / 2, (y0 + y1) / 2, 0.1));
      }
      this.sensors.push({ id: `sensor:${i}`, anchor: this.w(x, y, z).addScaledVector(inward, 0.08), zones });
    });
    this.scene.add(this.sensorGroup);
    this.requestRender();
  }

  setZone(entity: string, status: ZoneStatus) {
    if (status === "occupied") this.zoneOn.add(entity);
    else this.zoneOn.delete(entity);
    for (const s of this.sensors) {
      const m = s.zones.get(entity);
      if (m) m.visible = this.zonesShown && status === "occupied";
    }
    this.requestRender();
  }

  setZonesShown(v: boolean) {
    this.zonesShown = v;
    for (const s of this.sensors) for (const [e, m] of s.zones) m.visible = v && this.zoneOn.has(e);
    this.requestRender();
  }

  // ---------- lamp feedback: outline when selected, pulse on an outside change, bounce on a tap ----------

  private outline?: { entity: string; mat: MeshBasicMaterial; hulls: Mesh[]; own?: BoxGeometry };
  private ringTex?: Texture;
  /** running bursts per lamp (short animations; they keep the loop alive only while they last) */
  private bursts = new Map<string, { ring?: { sprite: Sprite; start: number }; bounce?: number }>();

  /**
   * Outlines the selected lamp (an inverted hull around each of its meshes, `t` m thick whatever their size);
   * null (or a TV, sensor…) removes it. Built on selection, freed on deselection.
   */
  private multi?: { entities: string[]; mat: MeshBasicMaterial; hulls: Mesh[] };

  /** Outlines every lamp of a multiple selection (empty: none), like setSelected does for one. */
  setMultiSelected(entities: readonly string[], color: Color | string | number = 0xffb53d) {
    const same = this.multi && this.multi.entities.length === entities.length && this.multi.entities.every((e, i) => e === entities[i]);
    if (same) {
      this.multi!.mat.color.set(color);
      return;
    }
    if (this.multi) {
      for (const h of this.multi.hulls) h.removeFromParent();
      this.multi.mat.dispose();
      this.multi = undefined;
    }
    if (entities.length) {
      const mat = new MeshBasicMaterial({ color, side: BackSide, toneMapped: false });
      const hulls = entities.flatMap((e) => (this.rigs.get(e)?.parts ?? []).map((part) => this.hullOf(part, mat)));
      this.multi = { entities: [...entities], mat, hulls };
    }
    this.requestRender();
  }

  /** An inverted hull around one part (`t` m thick whatever its size), added to it. */
  private hullOf(part: Mesh, mat: MeshBasicMaterial): Mesh {
    const geo = part.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const size = bb.getSize(new Vector3());
    const center = bb.getCenter(new Vector3());
    const [sx, sy, sz] = hullScale([size.x, size.y, size.z], 0.018);
    const hull = new Mesh(geo, mat);
    hull.scale.set(sx, sy, sz);
    hull.position.set(center.x * (1 - sx), center.y * (1 - sy), center.z * (1 - sz));
    hull.raycast = () => {};
    part.add(hull);
    return hull;
  }

  setSelected(entity: string | null, color: Color | string | number = 0xffb53d) {
    if (this.outline?.entity === entity) {
      this.outline?.mat.color.set(color);
      return;
    }
    if (this.outline) {
      for (const h of this.outline.hulls) h.removeFromParent();
      this.outline.own?.dispose();
      this.outline.mat.dispose(); // the other hulls share their part's geometry
      this.outline = undefined;
    }
    const rig = entity ? this.rigs.get(entity) : undefined;
    const parts = rig?.parts ?? (entity ? this.devices.parts(entity) : undefined);
    if (parts) {
      const mat = new MeshBasicMaterial({ color, side: BackSide, toneMapped: false });
      const hulls = parts.map((part) => {
        const geo = part.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const bb = geo.boundingBox!;
        const size = bb.getSize(new Vector3());
        const center = bb.getCenter(new Vector3());
        const [sx, sy, sz] = hullScale([size.x, size.y, size.z], 0.018);
        const hull = new Mesh(geo, mat);
        hull.scale.set(sx, sy, sz);
        // grow around the part's bounding-box center, not its origin (the sconce's bowl is off-center)
        hull.position.set(center.x * (1 - sx), center.y * (1 - sy), center.z * (1 - sz));
        hull.raycast = () => {};
        part.add(hull);
        return hull;
      });
      // LED segments shown instead of the body (WLED): one box hull around them all
      let own: BoxGeometry | undefined;
      if (rig?.leds) {
        rig.leds.computeBoundingBox();
        const bb = rig.leds.boundingBox!;
        const size = bb.getSize(new Vector3());
        own = new BoxGeometry(size.x + 0.036, size.y + 0.036, size.z + 0.036);
        const hull = new Mesh(own, mat);
        bb.getCenter(hull.position);
        hull.raycast = () => {};
        rig.group.add(hull);
        hulls.push(hull);
      }
      this.outline = { entity: entity!, mat, hulls, own };
    }
    this.requestRender();
  }

  /** A short ring around a lamp in its new color (`rgb`, sRGB; null: it went off): it changed from outside the card (feedback.ts). */
  pulse(entity: string, rgb: [number, number, number] | null) {
    const rig = this.rigs.get(entity);
    if (!rig) return;
    this.ringTex ??= ringTexture();
    const b = this.bursts.get(entity) ?? {};
    if (!b.ring) {
      const sprite = new Sprite(new SpriteMaterial({ map: this.ringTex, blending: AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, opacity: 0, toneMapped: false }));
      sprite.position.copy(rig.glow.position);
      sprite.renderOrder = 4;
      sprite.raycast = () => {};
      this.scene.add(sprite);
      b.ring = { sprite, start: 0 };
    }
    // the lamp's new color; a lamp that went off gets a pale ring
    const mat = b.ring.sprite.material as SpriteMaterial;
    if (rgb) mat.color.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, SRGBColorSpace);
    else mat.color.set(0xdfe6f0);
    b.ring.start = this.now();
    this.bursts.set(entity, b);
    this.requestRender();
  }

  /** The tapped lamp's shade pops a little (feedback for the tap). */
  bounce(entity: string) {
    if (!this.rigs.has(entity)) {
      if (this.devices.bounce(entity)) this.requestRender();
      return;
    }
    const b = this.bursts.get(entity) ?? {};
    b.bounce = this.now();
    this.bursts.set(entity, b);
    this.requestRender();
  }

  /** Advances pulses and bounces (~30 fps). */
  private burstLast = 0;
  private updateBursts(now: number): { draw: boolean; keep: boolean } {
    if (!this.bursts.size) return { draw: false, keep: false };
    if (now - this.burstLast < 33) return { draw: false, keep: true };
    this.burstLast = now;
    for (const [entity, b] of this.bursts) {
      const rig = this.rigs.get(entity);
      if (b.ring) {
        const k = (now - b.ring.start) / PULSE_MS;
        const f = pulseFrame(k);
        b.ring.sprite.scale.setScalar(f.scale);
        (b.ring.sprite.material as SpriteMaterial).opacity = f.opacity;
        if (k >= 1) {
          b.ring.sprite.removeFromParent();
          (b.ring.sprite.material as Material).dispose();
          b.ring = undefined;
        }
      }
      if (b.bounce !== undefined) {
        const k = (now - b.bounce) / BOUNCE_MS;
        const sc = k >= 1 ? 1 : bounceScale(k);
        for (const m of rig?.shadeMeshes ?? []) m.scale.setScalar(sc);
        if (k >= 1) b.bounce = undefined;
      }
      if (!b.ring && b.bounce === undefined) this.bursts.delete(entity);
    }
    return { draw: true, keep: this.bursts.size > 0 };
  }

  private clearBursts() {
    for (const b of this.bursts.values()) {
      if (!b.ring) continue;
      b.ring.sprite.removeFromParent();
      (b.ring.sprite.material as Material).dispose();
    }
    this.bursts.clear();
  }

  /** Slow auto-orbit; pauses while the user drags and resumes after a few idle seconds. */
  /**
   * The dashboard is being edited (panel view): the room doesn't turn, and a vertical swipe over it scrolls
   * the page, so the «Editar» bar can be reached where the view is taller than the screen (iPhone).
   */
  setEditing(on: boolean) {
    if (on) this.finishClose();
    if (this.controls.enabled === !on) return;
    this.controls.enabled = !on;
    this.canvas.style.touchAction = on ? "pan-y" : "none";
  }

  setAutoRotate(on: boolean, reduced = false) {
    if (this.top) on = false; // nothing to turn around in the top view
    if (on) this.finishClose();
    this.autoRotate = on;
    if (on) this.stopView();
    this.controls.autoRotate = on;
    this.controls.autoRotateSpeed = orbitSpeed(reduced);
    clearTimeout(this.resumeTimer);
    this.requestRender();
  }

  /**
   * Turns an "Ambiente" effect on (built lazily) or off (removed and disposed). Animated effects keep
   * the render loop running at ~30 fps while on, visible and motion is allowed.
   */
  setAmbience(key: SceneAmbienceKey, on: boolean, reducedMotion = false) {
    this.ambienceMotion = !reducedMotion;
    const cur = this.ambience.get(key);
    if (on && !cur) {
      const fx = createAmbienceEffect(key, this.room);
      if (!fx) return; // the room has no place for it
      fx.setDay?.(this.day);
      fx.setSun?.(this.sunDir);
      this.ambience.set(key, fx);
      this.lightsDirty = true;
      this.scene.add(fx.object);
    } else if (!on && cur) {
      this.scene.remove(cur.object);
      cur.dispose();
      this.ambience.delete(key);
    }
    if (!this.ambienceMotion) for (const fx of this.ambience.values()) fx.still?.();
    this.requestRender();
  }

  /** Where the sun is (room coordinates, towards it), for the clear sky in the windows; null when unknown. */
  private sunDir: [number, number, number] | null = null;
  setSunDir(dir: [number, number, number] | null) {
    const same = dir && this.sunDir ? dir.every((v, i) => Math.abs(v - this.sunDir![i]) < 1e-3) : dir === this.sunDir;
    if (same) return;
    this.sunDir = dir;
    let used = false;
    for (const fx of this.ambience.values()) if (fx.setSun) (fx.setSun(dir), (used = true));
    if (used) this.requestRender();
  }

  /** Day or night outside: the windows' weather effects light their exterior by day. */
  private day = false;
  setDay(day: boolean) {
    if (day === this.day) return;
    this.day = day;
    if (this.bright) this.applyBright();
    for (const fx of this.ambience.values()) fx.setDay?.(day);
    this.requestRender();
  }

  // ---------- sunlight through the windows ----------

  private sun?: { meshes: Map<SunSurface, Mesh>; mat: Material; tex: Texture };

  /** A wall's sun patch and window glow show while the wall stands (hidden with it in the cutaway, like the lamp decals). */
  private wallShown(wall: SunSurface) {
    const rig = wall === "floor" ? undefined : this.walls.find((w) => w.name === wall);
    return !rig || rig.fade > 0.5;
  }

  /**
   * The patches of sunlight on the floor and the walls (sun-patch.ts), one additive mesh per surface with soft
   * edges (a wall's hides with the wall in the cutaway); an empty list removes them. Static: rebuilt only when the
   * card passes new patches (the sun moved, the weather changed, a blind moved).
   */
  setSunPatches(patches: SunPatch[], rgb: [number, number, number], strength: number) {
    if (this.sun) {
      for (const m of this.sun.meshes.values()) {
        this.scene.remove(m);
        m.geometry.dispose();
      }
      this.sun.mat.dispose();
    }
    const usable = strength > 0.02 ? patches : [];
    if (!usable.length) {
      this.sun?.tex.dispose();
      this.sun = undefined;
      return this.requestRender();
    }
    const tex = this.sun?.tex ?? sunTexture();
    const { length: L, depth: D } = this.room.size;
    const by = new Map<SunSurface, { pos: number[]; uv: number[] }>();
    let opacity = 0;
    for (const p of usable) {
      opacity = Math.max(opacity, p.strength);
      const surface = p.surface ?? "floor";
      const buf = by.get(surface) ?? { pos: [], uv: [] };
      by.set(surface, buf);
      // a fan of triangles over the convex polygon; just off the floor, or 1 cm in front of the wall
      for (let i = 1; i < p.points.length - 1; i++) {
        for (const k of [0, i, i + 1]) {
          const w = this.w(...surfacePoint(surface, p.points[k]![0], p.points[k]![1], L, D, surface === "floor" ? 0.015 : 0.01));
          buf.pos.push(w.x, w.y, w.z);
          buf.uv.push(p.uv[k]![0], p.uv[k]![1]);
        }
      }
    }
    // in the bright light (an even, warm daylight already) the patch is golden and softer: a white one added on
    // top washes the floor's colour out and reads cold
    const tone = this.bright ? rgb.map((v, i) => v + (BRIGHT_SUN[i]! - v) * 0.6) : rgb;
    const mat = new MeshBasicMaterial({
      map: tex,
      color: new Color().setRGB(tone[0]! / 255, tone[1]! / 255, tone[2]! / 255, SRGBColorSpace),
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      opacity: 0.75 * opacity * strength * (this.bright ? 0.6 : 1),
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const meshes = new Map<SunSurface, Mesh>();
    for (const [surface, buf] of by) {
      const geo = new BufferGeometry();
      geo.setAttribute("position", new BufferAttribute(new Float32Array(buf.pos), 3));
      geo.setAttribute("uv", new BufferAttribute(new Float32Array(buf.uv), 2));
      const mesh = new Mesh(geo, mat);
      mesh.renderOrder = 1;
      mesh.raycast = () => {};
      mesh.visible = this.wallShown(surface);
      this.scene.add(mesh);
      meshes.set(surface, mesh);
    }
    this.sun = { meshes, mat, tex };
    this.requestRender();
  }

  // ---------- daylight near the windows ----------

  private sky?: { mesh: Mesh; tex: Texture };

  /**
   * The soft daylight each window throws on the floor in front of it (window-light.ts), as one additive mesh
   * with a gradient that fades away from the wall and at the sides; an empty list removes it. Static: rebuilt only
   * when the card passes new glows (day / night, weather, the sun's height in steps, a cover moved).
   */
  setWindowGlow(glows: WindowGlow[], rgb: [number, number, number]) {
    if (this.sky) {
      this.scene.remove(this.sky.mesh);
      this.sky.mesh.geometry.dispose();
      (this.sky.mesh.material as Material).dispose();
    }
    const usable = glows.filter((g) => g.strength > 0.01);
    if (!usable.length) {
      this.sky?.tex.dispose();
      this.sky = undefined;
      return this.requestRender();
    }
    const tex = this.sky?.tex ?? skyTexture();
    const pos: number[] = [];
    const uv: number[] = [];
    const color: number[] = [];
    const tint = new Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, SRGBColorSpace);
    for (const g of usable) {
      // two triangles over the quad (corners: wall-left, wall-right, far-right, far-left); strength per vertex
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const w = this.w(g.points[k]![0], g.points[k]![1], 0.012);
        pos.push(w.x, w.y, w.z);
        uv.push(k === 0 || k === 3 ? 0 : 1, k < 2 ? 1 : 0);
        color.push(tint.r * g.strength, tint.g * g.strength, tint.b * g.strength);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    geo.setAttribute("color", new BufferAttribute(new Float32Array(color), 3));
    const mat = new MeshBasicMaterial({
      map: tex,
      vertexColors: true,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      opacity: GLOW_OPACITY,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const mesh = new Mesh(geo, mat);
    mesh.renderOrder = 1;
    mesh.raycast = () => {};
    this.scene.add(mesh);
    this.sky = { mesh, tex };
    this.requestRender();
  }

  /** Advances animated ambience effects (throttled to ~30 fps). Returns true while any is animating. */
  private syncAmbienceLights() {
    if (!this.lightsDirty) return;
    const fxs = [...this.ambience.values()].filter((fx) => fx.setLights);
    if (!fxs.length) return;
    this.lightsDirty = false;
    const lights = [...this.rigs.values()].filter((r) => r.point.intensity > 0).map((r) => ({ pos: r.point.position, color: r.point.color, k: Math.min(1, r.point.intensity / r.max) }));
    for (const fx of fxs) fx.setLights!(lights);
  }

  private animateAmbience(now: number): { animating: boolean; drew: boolean } {
    if (!this.ambienceMotion) return { animating: false, drew: false };
    // effects off screen (or behind the camera) do not keep the loop alive; camera moves re-check them
    const fxs = [...this.ambience.values()].filter((fx) => fx.animate && (!fx.active || fx.active(this.camera)));
    if (!fxs.length) return { animating: false, drew: false };
    if (now - this.ambienceLast < 33) return { animating: true, drew: false };
    this.ambienceLast = now;
    for (const fx of fxs) fx.animate!(now / 1000);
    return { animating: true, drew: true };
  }

  // ---------- wall light ----------

  /**
   * Each light tints its nearest wall(s) with its current color. Always on (built with the room, freed
   * on dispose); static: decals only change when a light does (including fades and simulated states).
   */
  private setWallLight(on: boolean) {
    if (on === !!this.wallLight) return;
    if (on) {
      const groups = new Map<Surface, Group>();
      for (const w of this.walls) {
        const g = new Group();
        g.visible = w.fade > 0.5;
        groups.set(w.name, g);
        this.scene.add(g);
      }
      this.wallLight = { tex: radialTexture(), fan: fanTexture(), geo: new PlaneGeometry(1, 1), groups };
      for (const rig of this.rigs.values()) this.addDecals(rig);
    } else {
      const wl = this.wallLight!;
      for (const rig of this.rigs.values()) this.removeDecals(rig);
      for (const g of wl.groups.values()) this.scene.remove(g);
      wl.geo.dispose();
      wl.tex.dispose();
      wl.fan.dispose();
      this.wallLight = undefined;
    }
    this.requestRender();
  }

  private addDecals(rig: LightRig) {
    const wl = this.wallLight;
    if (!wl) return;
    const yaw: Record<WallName, number> = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 };
    const inward: Record<Surface, Vector3> = { north: new Vector3(0, 0, 1), south: new Vector3(0, 0, -1), west: new Vector3(1, 0, 0), east: new Vector3(-1, 0, 0), ceiling: new Vector3(0, -1, 0) };
    rig.decals = lightDecals(rig.cfg.position, rig.cfg.kind, this.room.size).map((d) => {
      const map = d.shape === "fan" ? wl.fan : wl.tex;
      const mesh = new Mesh(wl.geo, new MeshBasicMaterial({ map, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
      mesh.position.copy(this.w(...d.center)).addScaledVector(inward[d.wall], 0.014);
      if (d.wall === "ceiling") mesh.rotation.x = Math.PI / 2; // facing down
      else mesh.rotation.y = yaw[d.wall];
      mesh.scale.set(d.size, d.size * d.aspect, 1);
      mesh.renderOrder = 1;
      mesh.visible = false;
      mesh.userData.blueprintOpacity = 0.6; // style: blueprint: a softer wash on the blue sheet
      wl.groups.get(d.wall)!.add(mesh);
      return { mesh, strength: d.strength };
    });
    this.tintDecals(rig);
  }

  private removeDecals(rig: LightRig) {
    for (const d of rig.decals ?? []) {
      d.mesh.removeFromParent();
      (d.mesh.material as Material).dispose(); // geometry and texture are shared, freed with the option
    }
    rig.decals = undefined;
  }

  private tintDecals(rig: LightRig) {
    if (!rig.decals) return;
    const o = rig.out;
    const on = !!o && o.perceived > 0 && rig.available;
    for (const d of rig.decals) {
      const m = d.mesh.material as MeshBasicMaterial;
      m.color.copy(rig.surface);
      m.opacity = on ? Math.min(1, o!.poolOpacity * d.strength * 0.85) : 0;
      d.mesh.visible = on;
    }
  }

  // ---------- "Vistas" ----------

  /**
   * Flies the camera to a preset (room coordinates) along an arc around the room, then lets it sway
   * gently for a while (not with reduced motion). Runs the render loop only during the move/sway.
   */
  flyToView(position: RoomPosition, target: RoomPosition, reducedMotion = false, sway = !reducedMotion) {
    if (this.top) return; // the card goes back to 3D first (a saved view, the roulette's table)
    this.dropClose();
    this.userMoved = true;
    this.tween = null;
    this.stopView();
    const v = (p: Vector3): Vec3 => [p.x, p.y, p.z];
    const from: CameraPose = { pos: v(this.camera.position), target: v(this.controls.target), fov: this.camera.fov };
    const look = this.w(...target);
    const eye = this.w(...position);
    if (!this.print?.camera) {
      const off = eye.clone().sub(look);
      if (off.length() < VIEW_MIN) eye.copy(look).add(off.setLength(VIEW_MIN));
    }
    const to: CameraPose = { pos: v(eye), target: v(look), fov: this.baseFov };
    const dist = Math.hypot(to.pos[0] - from.pos[0], to.pos[1] - from.pos[1], to.pos[2] - from.pos[2]);
    this.view = { from, to, start: this.now(), ms: flyDuration(dist, reducedMotion), reduced: reducedMotion, sway };
    this.requestRender();
  }

  /** Cancels a "Vistas" move or sway (user input, another tween) and restores the normal field of view. */
  private stopView() {
    if (!this.view && !this.sway) return;
    if (this.sway) {
      this.camera.position.copy(this.sway.pos);
      this.controls.target.copy(this.sway.target);
    }
    this.view = null;
    this.sway = null;
    if (this.camera.fov !== this.baseFov) {
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Advances the "Vistas" move/sway. Returns whether to render now and whether to keep the loop. */
  private updateView(now: number): { draw: boolean; keep: boolean } {
    if (this.view) {
      const v = this.view;
      const k = Math.min(1, (now - v.start) / v.ms);
      const f = viewFrame(v.from, v.to, [this.homeTarget.x, 1.2, this.homeTarget.z], k, v.reduced);
      this.camera.position.set(...f.pos);
      this.controls.target.set(...f.target);
      this.camera.fov = f.fov;
      this.camera.updateProjectionMatrix();
      if (k >= 1) {
        this.view = null;
        if (v.sway) this.sway = { start: now, last: 0, pos: this.camera.position.clone(), target: this.controls.target.clone() };
      }
      return { draw: true, keep: true };
    }
    if (!this.sway) return { draw: false, keep: false };
    const sw = this.sway;
    const t = (now - sw.start) / 1000;
    const env = swayEnvelope(t);
    if (env === 0 && t > 1) {
      this.stopView(); // back to the exact preset, loop can stop
      return { draw: true, keep: false };
    }
    if (now - sw.last < 33) return { draw: false, keep: true }; // ~30 fps is plenty for a slow sway
    sw.last = now;
    const o = swayOffset(t);
    this.camera.position.set(sw.pos.x + o.pos[0] * env, sw.pos.y + o.pos[1] * env, sw.pos.z + o.pos[2] * env);
    this.controls.target.set(sw.target.x + o.target[0] * env, sw.target.y + o.target[1] * env, sw.target.z + o.target[2] * env);
    return { draw: true, keep: true };
  }

  // ---------- "Impresora" (display only: nothing is sent to HA) ----------

  /** Starts printing a figure on the 3D printer: close-up camera, printer light on in 3D, layer-by-layer reveal. */
  startPrint(id: string, reducedMotion = false, camera = true) {
    const printer = this.room.printer;
    const printerParts = this.printerParts;
    if (!printer || !printerParts) return; // a room without the printer
    const saved = this.print?.saved ?? this.close?.saved ?? { pos: this.camera.position.clone(), target: this.controls.target.clone() };
    this.endPrintJob();
    const job = buildFigure(id);
    // on the bed center, facing the close-up camera; moves with the bed
    job.group.position.copy(this.w(...printer.bed));
    job.group.rotation.y = Math.atan2(-0.65, -0.68);
    printerParts.bed.add(job.group);
    // (the top view keeps its framing: no close-up, nothing to restore)
    this.print = { job, id, start: this.now(), last: 0, reduced: reducedMotion, saved, camera: camera && !this.top };
    this.setOverride(printer.light, { lit: true, rgb: [255, 236, 210], level: 0.45 });
    if (!camera || this.top) return this.requestRender(); // Modo vivo / top view: prints in the background, the view stays
    this.controls.minDistance = 0.3;
    // low and a bit to the side: the figure stays visible under the toolhead while it prints
    this.flyToView(printer.view.position, printer.view.target, reducedMotion);
  }

  /** "Salir": removes the print, restores the light and the camera. */
  stopPrint() {
    if (!this.print) return;
    const { saved, camera } = this.print;
    this.endPrintJob();
    // switched to the top view meanwhile: it stays (a 3D pose would tilt a camera that can't be turned back)
    if (!camera || this.top) return;
    // (the nearest a pinch goes comes back once the camera is away from the bed, see tick)
    this.flyTo(saved.pos, saved.target, 900);
  }

  get printing(): string | null {
    return this.print?.id ?? null;
  }

  private endPrintJob() {
    const p = this.print;
    if (!p) return;
    p.job.group.removeFromParent();
    p.job.dispose();
    this.print = undefined;
    this.placePrinter(0, 0, PRINTER_HOME_DELTA);
    if (this.room.printer) this.setOverride(this.room.printer.light, null);
    this.requestRender();
  }

  /** Moves the printer parts: bed along room Y, toolhead along X, gantry (beam, head, its light) along Z. */
  private placePrinter(headX: number, bedY: number, gantry: number) {
    const printerParts = this.printerParts;
    if (!printerParts || !this.room.printer) return;
    printerParts.bed.position.set(0, 0, bedY);
    printerParts.head.position.set(headX, gantry - PRINTER_HOME_DELTA, 0);
    printerParts.beam.position.set(0, gantry - PRINTER_HOME_DELTA, 0);
    const rig = this.rigs.get(this.room.printer.light);
    if (rig) rig.group.position.y = gantry - PRINTER_HOME_DELTA;
  }

  private setOverride(entity: string, color: DisplayColor | null) {
    const rig = this.rigs.get(entity);
    if (!rig) return;
    rig.override = color ?? undefined;
    rig.fade = undefined;
    const c = color ?? rig.real;
    if (c) this.applyColor(rig, c);
    this.requestRender();
  }

  /** Advances the print (~30 fps). Keeps the loop alive only while printing; then holds the finished figure. */
  private updatePrint(now: number): { draw: boolean; keep: boolean } {
    const p = this.print;
    if (!p) return { draw: false, keep: false };
    const t = p.reduced ? PRINT_SECONDS : (now - p.start) / 1000;
    const done = t >= PRINT_SECONDS;
    if (!done && now - p.last < 33) return { draw: false, keep: true };
    if (done && p.last < 0) return { draw: false, keep: false }; // finished frame already drawn
    p.last = done ? -1 : now;
    const h = p.job.height;
    const m = motionAt(t, h);
    const printer = this.room.printer!;
    const bedTopY = printer.bed[2]; // world y = room z
    p.job.reveal.value = bedTopY + revealHeight(t, h) + (done ? 0.01 : 0);
    p.job.hot.value = m.printing ? 1 : 0;
    // gantry delta: the nozzle tip (head bottom, 7 cm under the beam axis) rides on the current layer
    // the head's resting x (5.51) is 9 cm left of the bed center: sweep around the figure instead
    this.placePrinter(m.printing ? m.headX + 0.09 : m.headX, m.bedY, bedTopY + m.nozzleZ + 0.07 - printer.beamY);
    this.onPrintProgress?.(Math.min(100, Math.floor((t / PRINT_SECONDS) * 100)));
    return { draw: true, keep: !done };
  }

  // ---------- stage 5: residents, seasonal decoration, roulette pawn, Simon ----------

  /** The residents (built once per list; `spots`: where each one is now). An empty list removes them. */
  setResidents(list: Resident[], spots: Spot[]) {
    if (!list.length) {
      if (!this.residents) return;
      this.scene.remove(this.residents.object);
      this.residents.dispose();
      this.residents = undefined;
      return this.requestRender();
    }
    if (!this.residents) {
      this.residents = new ResidentsLayer(this.room, () => this.requestRender());
      this.residents.setMotion(this.residentMotion);
      this.scene.add(this.residents.object);
    }
    this.residents.set(list, spots);
    this.requestRender();
  }

  /** Sends a resident to a new spot: a short walk (`animate`) or there at once. */
  moveResident(id: string, to: Spot, animate: boolean) {
    if (this.residents?.go(id, to, animate, this.now())) this.requestRender();
  }

  /** An order from a resident's panel (residents-scene.ts); settles when the resident has done it. */
  commandResident(id: string, cmd: ResidentCommand, animate: boolean): Promise<void> {
    const done = this.residents?.command(id, cmd, animate, this.now()) ?? Promise.resolve();
    this.requestRender();
    return done;
  }

  /** Where a resident is (or is walking to) and the clips its own model brings. */
  residentInfo(id: string) {
    return this.residents?.info(id);
  }

  // ---------- «Ver de cerca» (close-up.ts) ----------

  /** The resident the camera is beside, or on its way to. */
  get closeTo(): string | undefined {
    return this.close && this.close.phase !== "out" ? this.close.id : undefined;
  }

  /**
   * Flies to a resident and stays beside it wherever it goes, until leaveClose(). Any other camera move (a saved view,
   * «Centrar», the top view, the printer…) ends it as well: everything it changes is put back in dropClose(), and
   * onCloseEnd tells the card. `reduced`: no flight and no lag. False when there is no such resident.
   */
  lookClosely(id: string, reduced = false): boolean {
    const f = this.residents?.focus(id);
    if (!f) return false;
    if (this.closeTo === id) return true;
    this.stopView();
    this.tween = null;
    this.stopInertia();
    const v = (p: Vector3): Vec3 => [p.x, p.y, p.z];
    const from: CameraPose = { pos: v(this.camera.position), target: v(this.controls.target), fov: this.camera.fov };
    let saved = this.close?.saved ?? { pos: this.camera.position.clone(), target: this.controls.target.clone(), moved: this.userMoved, top: this.top, fov: this.baseFov, topSaved: this.topSaved };
    if (this.close) this.dropClose(false);
    if (this.print?.camera) {
      // the figure goes on printing by itself; «Volver» goes to where the view was before it
      saved = { ...this.print.saved, moved: true, top: false, fov: this.baseFov, topSaved: undefined };
      this.print.camera = false;
    }
    this.setAutoRotate(false);
    if (this.top) this.setTopView(false, true);
    const limits = closeLimits(f.size, this.baseFov, this.camera.aspect);
    const env = this.closeEnv(limits.min);
    const viewer = toOrbit([from.pos[0] - f.body[0], from.pos[1] - f.body[1], from.pos[2] - f.body[2]]).az;
    const at = { el: CLOSE_EL, dist: limits.body };
    this.close = {
      id,
      phase: "in",
      cam: new CloseCamera(f.body, f.face, limits),
      env,
      want: entryPose(f.body, f.face, f.gaze, viewer, at, { ...env, wide: limits.wide[0], need: 0.88, others: this.residents?.others(id) }),
      pose: from,
      from,
      start: this.now(),
      ms: reduced ? 0 : flyDuration(Math.hypot(...from.pos.map((p, i) => p - f.body[i])), false),
      reduced,
      sharp: this.sharpness(),
      saved,
    };
    if (this.close.want.dist < limits.body * 0.99) this.close.cam.meant(limits.body);
    this.userMoved = true;
    this.controls.enablePan = false;
    this.controls.zoomToCursor = false;
    this.controls.minDistance = limits.min;
    this.controls.maxDistance = limits.max;
    this.camera.near = CLOSE_NEAR;
    this.camera.updateProjectionMatrix();
    this.closeRest();
    this.residents?.setFine(true);
    this.applyRatio();
    this.requestRender();
    return true;
  }

  /** The viewer has told a resident to do something: the camera beside it may go round to its face again. */
  closeOrder(id: string) {
    if (this.closeTo === id) this.close!.cam.order();
  }

  /** «Volver»: back to where the camera was (at once with `reduced`), with its limits and its sharpness. */
  leaveClose(reduced = false) {
    const c = this.close;
    if (!c || c.phase === "out") return;
    if (reduced || c.reduced) return this.finishClose();
    this.stopInertia();
    c.phase = "out";
    c.from = c.pose;
    c.start = this.now();
    const home = this.closeBack(c.saved);
    c.ms = flyDuration(Math.hypot(...home.pos.map((p, i) => p - c.pose.pos[i])), false);
    this.controls.enableRotate = this.controls.enableZoom = false; // it is on its way: fingers wait
    this.residents?.setFine(false);
    this.applyRatio();
    this.onCloseEnd?.();
    this.requestRender();
  }

  /** The pose to go back to: the one it had, or the home framing of the size the card has now when nobody had moved it. */
  private closeBack(s: NonNullable<typeof this.close>["saved"]): CameraPose {
    const v = (p: Vector3): Vec3 => [p.x, p.y, p.z];
    if (s.moved || s.top) return { pos: v(s.pos), target: v(s.target), fov: s.top ? s.fov : this.baseFov };
    return { pos: v(this.homePosition()), target: v(this.homeLook()), fov: this.baseFov };
  }

  private finishClose() {
    const c = this.close;
    if (!c) return;
    const s = c.saved;
    this.dropClose();
    if (s.top) {
      this.setTopView(true, true);
      this.topSaved = s.topSaved;
    }
    const to = this.closeBack(s);
    this.camera.position.set(...to.pos);
    this.controls.target.set(...to.target);
    this.controls.minDistance = this.top ? this.H + 0.8 : ROOM_MIN;
    this.controls.update();
    this.userMoved = s.moved;
    this.requestRender();
  }

  /** The camera is free again, where it is: limits, gestures, near plane and sharpness as they were. */
  private dropClose(tell = true) {
    const c = this.close;
    if (!c) return;
    const told = c.phase === "out";
    this.stopInertia();
    if (!told) this.setPose(c.pose);
    this.close = undefined;
    this.softStill = c.reduced;
    this.controls.enablePan = this.controls.enableRotate = this.controls.enableZoom = true;
    this.controls.zoomToCursor = true;
    // (minDistance: once whatever moves the camera now has taken it away, see tick)
    this.controls.maxDistance = Math.max(13, this.homeDistance() * 1.4);
    this.camera.near = NEAR;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.residents?.setFine(false);
    this.applyRatio();
    if (tell && !told) this.onCloseEnd?.();
    this.requestRender();
  }

  private sharpness(): Sharpness {
    return new Sharpness(sharpLevels({ dpr: window.devicePixelRatio || 1, base: this.basePixelRatio, coarse: this.coarse, saving: this.saving }));
  }

  /** Whatever turn or zoom the last gesture still had to run off is over: it belongs to the view that ends here. */
  private stopInertia() {
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
  }

  /** The card changed size (a phone turned round): the same part of the resident as before fills it. */
  private fitClose() {
    const c = this.close!;
    const was = c.cam.limits.body;
    const f = this.residents?.focus(c.id);
    if (!f) return;
    const limits = closeLimits(f.size, this.baseFov, this.camera.aspect);
    c.cam.limits = limits;
    c.env = { ...c.env, min: limits.min };
    c.want = { ...c.want, dist: Math.max(limits.min, Math.min(limits.max, (c.want.dist * limits.body) / was)) };
    this.controls.minDistance = limits.min;
    this.controls.maxDistance = limits.max;
  }

  /** The room and what stands in it, for the camera to keep out of. */
  private closeEnv(min: number): CloseEnv {
    const solids: Solid[] = [];
    for (const f of this.room.furniture) {
      if (f.finish === "rug") continue;
      for (const [x0, x1, y0, y1, z0, z1] of f.boxes) if (z1 > FLAT) solids.push([x0 - this.L / 2, z0, y0 - this.D / 2, x1 - this.L / 2, z1, y1 - this.D / 2]);
    }
    // lamps and devices (a tree, a fan) as they are drawn
    const box = new Box3();
    const lamps = [...this.rigs.values()].flatMap((r) => r.parts.filter((m) => m.visible));
    for (const m of [...lamps, ...this.devices.drawn().flatMap((d) => d.meshes)]) {
      box.setFromObject(m);
      const { min: a, max: b } = box;
      if (box.isEmpty() || b.y < FLAT || b.x - a.x > this.L * 0.6 || b.z - a.z > this.D * 0.6) continue;
      const g = (m as InstancedMesh).isInstancedMesh ? undefined : m.geometry;
      if (!g?.attributes.position) {
        solids.push([a.x, a.y, a.z, b.x, b.y, b.z]);
        continue;
      }
      const at = (g.attributes.position as BufferAttribute).clone().applyMatrix4(m.matrixWorld);
      solids.push(...pieces(at.array, g.index?.array).filter((p) => p[4] > FLAT));
    }
    return { room: [-this.L / 2, 0, -this.D / 2, this.L / 2, this.H, this.D / 2], solids, min };
  }

  /** One frame beside the resident; returns whether the picture moved (or still has to). */
  private updateClose(now: number): boolean {
    let c = this.close!;
    const f = this.residents?.focus(c.id);
    if (!f && c.phase !== "out") {
      // it is not in the house any more
      this.leaveClose(c.reduced);
      if (!this.close) return true;
      c = this.close;
    }
    const k = c.ms ? Math.max(0, Math.min(1, (now - c.start) / c.ms)) : 1;
    if (c.phase === "out" || !f) {
      if (k >= 1) this.finishClose();
      else this.setPose(approach(this.closeBack(c.saved), c.from, 1 - k));
      return true;
    }
    const dt = c.last === undefined ? 1 / 60 : Math.max(0.001, Math.min(0.1, (now - c.last) / 1000));
    c.last = now;
    // the fingers turn and zoom the viewer's own pose (closeRest), not the one furniture and walls leave
    this.readWant();
    this.closeRest();
    this.controls.update();
    this.readWant();
    // its face, not its back (without motion only the angle it starts from is chosen)
    const env = { ...c.env, others: this.residents!.others(c.id) };
    if (c.phase === "on" && !c.reduced) c.want = c.cam.turn(c.want, f, dt, env);
    const at = c.cam.update(f.body, f.face, c.want, dt, env, c.reduced, f.ahead);
    const was = c.pose;
    c.pose = { pos: at.pos, target: at.target, fov: this.baseFov };
    if (c.phase === "in" && k < 1) {
      const way = approach(c.from, c.pose, k);
      this.setPose(way);
      c.pose = way; // (left half way, it goes on from there)
      return true;
    }
    c.phase = "on";
    this.setPose(c.pose);
    return at.moving || Math.hypot(...at.pos.map((v, i) => v - was.pos[i])) > 1e-5;
  }

  /** The soft light on the resident looked at (watch-light.ts), for the light there is where it is. True while it changes. */
  private updateSoftLight(now: number): boolean {
    if (!this.residents) return false;
    const c = this.close;
    const f = c && c.phase !== "out" ? this.residents.focus(c.id) : undefined;
    const dt = Math.max(0.001, Math.min(0.1, (now - this.softAt) / 1000));
    this.softAt = now;
    let level = 0;
    if (f) {
      const lum = (l: { color: Color }) => 0.2126 * l.color.r + 0.7152 * l.color.g + 0.0722 * l.color.b;
      const lamps = [...this.rigs.values()].flatMap(({ point: p }) => (p.intensity > 0 ? [{ pos: p.position.toArray() as Vec3, power: p.intensity * lum(p), reach: p.distance }] : []));
      const fill = { sky: this.hemi.intensity * lum(this.hemi), ground: this.hemi.intensity * lum({ color: this.hemi.groundColor }) };
      // (in steps: what a flickering lamp does is not worth a frame)
      level = Math.round(watchLevel(lightThere(f.body, fill, lamps), this.day) * 50) / 50;
    }
    return this.residents.watch(f ? c!.id : undefined, level, dt, c?.reduced ?? this.softStill);
  }

  /** What the fingers have made of the viewer's pose. */
  private readWant() {
    const { position: p } = this.camera;
    const { target: t } = this.controls;
    this.close!.want = toOrbit([p.x - t.x, p.y - t.y, p.z - t.z]);
  }

  /**
   * Between frames the camera waits at the viewer's own pose: OrbitControls moves it as the fingers move, before the
   * next frame, and that is the pose they mean to change.
   */
  private closeRest() {
    const c = this.close!;
    const focus = c.cam.focus(c.want.dist);
    const dir = dirOf(c.want.az, c.want.el);
    this.controls.target.set(...focus);
    this.camera.position.set(focus[0] + dir[0] * c.want.dist, focus[1] + dir[1] * c.want.dist, focus[2] + dir[2] * c.want.dist);
  }

  private setPose(p: CameraPose) {
    this.camera.position.set(...p.pos);
    this.controls.target.set(...p.target);
    this.camera.lookAt(this.controls.target);
    if (this.camera.fov !== p.fov) {
      this.camera.fov = p.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Motion turned off: walks end at their destination. */
  settleResidents() {
    if (this.residents?.settle()) this.requestRender();
  }

  /** The seasonal decoration (null: none). Static: built when the season changes, then never redrawn on its own. */
  setSeason(season: Season | null) {
    if ((this.decor?.season ?? null) === season) return;
    if (this.decor) {
      this.scene.remove(this.decor.d.object);
      this.decor.d.dispose();
      this.decor = undefined;
    }
    const d = season ? createSeasonDecor(season, this.room) : null;
    if (d && season) {
      this.decor = { season, d };
      this.scene.add(d.object);
    }
    this.requestRender();
  }

  /** Christmas mode's presents under the `xmas_tree` switches (null: their usual three). */
  setGifts(g: import("./xmas").Gifts | null) {
    if (this.devices.setGifts(g)) this.requestRender();
  }

  /** The seasonal decoration is hidden while the manual pumpkin takes its spot. */
  setSeasonHidden(hidden: boolean) {
    if (!this.decor || this.decor.d.object.visible === !hidden) return;
    this.decor.d.object.visible = !hidden;
    this.requestRender();
  }

  /** The roulette's winner on the table: a pawn of its colour (null removes it). */
  setPawn(rgb: [number, number, number] | null) {
    if (this.pawn) {
      this.scene.remove(this.pawn.group);
      this.pawn.dispose();
      this.pawn = undefined;
    }
    const t = this.room.table;
    if (rgb && t) {
      const c = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
      const m = buildParts([
        { shape: "cyl", size: [0.05, 0.02, 0.06], pos: [0, 0.01, 0], color: c },
        { shape: "cyl", size: [0.022, 0.08, 0.04], pos: [0, 0.06, 0], color: c },
        { shape: "sphere", size: [0.035, 0.035, 0.035], pos: [0, 0.12, 0], color: c },
        { shape: "sphere", size: [0.012, 0.012, 0.012], pos: [0, 0.165, 0], color: c, glow: true },
      ]);
      m.group.position.copy(this.w(t[0], t[1], t[2]));
      m.group.scale.setScalar(1.6);
      m.group.traverse((o) => ((o as { raycast?: unknown }).raycast = () => {}));
      this.scene.add(m.group);
      this.pawn = { group: m.group, dispose: () => m.dispose() };
    }
    this.requestRender();
  }

  /** Simon: shows a lamp lit in `rgb` (display only, the real/simulated state is untouched); null shows it as it is. */
  previewLight(entity: string, rgb: [number, number, number] | null, level = 1) {
    this.setOverride(entity, rgb ? { lit: true, rgb, level } : null);
  }

  /** The table's camera position for the roulette: from the room's home direction, close. */
  flyToTable(reducedMotion = false): boolean {
    const t = this.room.table;
    if (!t || this.top) return false;
    const target = this.w(t[0], t[1], t[2]);
    // from the home side but steep (over the lamps and chairs around the table)
    const home = this.camera.aspect < 0.85 ? this.homeDirTall : this.homeDirWide;
    const dir = new Vector3(home.x, Math.max(home.y, 0.9), home.z).normalize();
    const pos = target.clone().addScaledVector(dir, this.camera.aspect < 0.85 ? 3.6 : 2.8);
    const room = (v: Vector3): RoomPosition => [v.x + this.L / 2, v.z + this.D / 2, v.y];
    this.flyToView(room(pos), room(target), reducedMotion, false);
    return true;
  }

  // ---------- "Modo vivo" events (display only) ----------

  /** Starts an event: the printer and the TV reuse their systems (no camera move); the rest is built here. */
  startLiveEvent(ev: LiveEvent, durationMs: number, pick: number) {
    const id = ev.id;
    this.endLive();
    let tv: object | undefined;
    if (id === "printer") {
      if (!this.print) this.startPrint(FIGURES[Math.floor(pick * FIGURES.length) % FIGURES.length].id, false, false);
    } else if (id === "tv") {
      if (!this.tv) {
        this.startTv(TV_SHOWS[Math.floor(pick * TV_SHOWS.length) % TV_SHOWS.length].id);
        tv = this.tv;
      }
    }
    const effect = createLiveEvent(ev, durationMs, this.glowTex, this.room);
    if (effect) this.scene.add(effect.object);
    this.live = { id, effect, start: this.now(), last: 0, tv };
    this.requestRender();
  }

  /** Ends the running event: a short fade (shrink) unless `now`, then everything is disposed. */
  stopLiveEvent(now = false) {
    const lv = this.live;
    if (!lv) return;
    if (lv.id === "printer" && this.print && !this.print.camera) this.stopPrint();
    if (lv.id === "tv" && lv.tv && this.tv === lv.tv) this.stopTv(); // not a show or camera the user chose since
    if (now || !lv.effect) return this.endLive();
    lv.fadeFrom ??= this.now();
    this.requestRender();
  }

  get liveEvent(): string | null {
    return this.live?.id ?? null;
  }

  private endLive() {
    const lv = this.live;
    if (!lv) return;
    if (lv.effect) {
      this.scene.remove(lv.effect.object);
      lv.effect.dispose();
    }
    this.live = undefined;
    this.requestRender();
  }

  /** Animates the event (~30 fps) and its fade-out; static events cost nothing after the first frame. */
  private updateLive(now: number): { draw: boolean; keep: boolean } {
    const lv = this.live;
    if (!lv?.effect) return { draw: false, keep: false };
    if (lv.fadeFrom !== undefined) {
      const k = Math.min(1, (now - lv.fadeFrom) / 600);
      lv.effect.object.scale.setScalar(Math.max(0.001, 1 - k));
      if (k >= 1) this.endLive();
      return { draw: true, keep: k < 1 };
    }
    if (!lv.effect.update) return { draw: false, keep: false };
    if (now - lv.last < 33) return { draw: false, keep: true };
    lv.last = now;
    lv.effect.update(now - lv.start);
    return { draw: true, keep: true };
  }

  /**
   * Makes the printer tappable (pick id "printer"): a box from its bed up past the X beam. Its own light's
   * hit sphere, nearer to the eye, still wins where they overlap (that light's panel links to the printer's).
   */
  setPrinterTarget(on: boolean) {
    if (this.printerHit) {
      this.scene.remove(this.printerHit);
      this.printerHit.geometry.dispose();
      (this.printerHit.material as Material).dispose();
      this.printerHit = undefined;
    }
    const p = this.room.printer;
    if (on && p) {
      const z0 = p.bed[2] - 0.08;
      const z1 = p.beamY + 0.14;
      const hit = new Mesh(new BoxGeometry(0.5, z1 - z0, 0.46), new MeshBasicMaterial({ visible: false }));
      hit.position.copy(this.w(p.bed[0], p.bed[1], (z0 + z1) / 2));
      hit.userData.entity = "printer";
      this.scene.add(hit);
      this.printerHit = hit;
    }
  }

  /** Makes the 3D TV tappable (opens the TV's panel, pick id "tv") and gives it a marker anchor. */
  setTvTarget(on: boolean) {
    if (this.tvHit) {
      this.scene.remove(this.tvHit);
      this.tvHit.geometry.dispose();
      (this.tvHit.material as Material).dispose();
      this.tvHit = undefined;
    }
    const tv = this.room.tv;
    if (on && tv) {
      // the TV box plus a margin, invisible
      const hit = new Mesh(new BoxGeometry(...tv.hit.size), new MeshBasicMaterial({ visible: false }));
      hit.position.copy(this.w(...tv.hit.at));
      hit.userData.entity = "tv";
      this.scene.add(hit);
      this.tvHit = hit;
    }
    this.requestRender();
  }

  // ---------- TV shows (display only) ----------

  /**
   * Plays a show on the 3D TV; `still` (Modo ahorro / reduced motion) draws one frame and stops.
   * The camera (CAMERA_TV_ID, `cameraName` for its "Conectando…" message) and the real TV (REAL_TV_ID)
   * are feeds: the card pushes frames with setTvFrame / drawTvFeed (sharper 640x360 canvas).
   */
  startTv(id: string, still = false, cameraName = "Cámara") {
    this.stopTv();
    const tv = this.room.tv;
    if (!tv) return; // a room without a TV
    const feed = id === CAMERA_TV_ID || id === REAL_TV_ID;
    const canvas = document.createElement("canvas");
    canvas.width = feed ? 640 : 256;
    canvas.height = feed ? 360 : 144;
    const small = document.createElement("canvas");
    small.width = small.height = 8;
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    // screen: the front face of the TV box, facing the room
    const screen = new Mesh(new PlaneGeometry(tv.width, tv.height), new MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.position.copy(this.w(...tv.screen));
    this.scene.add(screen);
    // spill: the picture's average color on the TV wall and the floor in front (additive decals, no light)
    const spill = [
      { at: this.w(...tv.spillWall.at), size: tv.spillWall.size, floor: false },
      { at: this.w(...tv.spillFloor.at), size: tv.spillFloor.size, floor: true },
    ].map(({ at, size, floor }) => {
      const m = new Mesh(new PlaneGeometry(size[0], size[1]), new MeshBasicMaterial({ map: this.glowTex, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
      m.position.copy(at);
      if (floor) m.rotation.x = -Math.PI / 2;
      m.renderOrder = 1;
      this.scene.add(m);
      return m;
    });
    this.tv = { id, canvas, small, tex, screen, spill, start: this.now(), last: -Infinity, frame: 0, still, feed, fresh: false };
    if (this.pixel) this.tvMosaic(true);
    if (id === CAMERA_TV_ID) this.setTvMessage(`${cameraName} · Conectando…`);
    this.requestRender();
  }

  /** Camera feed: draws a frame on the screen (letterboxed); the next render uploads it. */
  setTvFrame(img: CanvasImageSource, w: number, h: number) {
    const tv = this.tv;
    if (!tv?.feed || !w || !h) return;
    const g = tv.canvas.getContext("2d")!;
    const k = Math.min(tv.canvas.width / w, tv.canvas.height / h);
    g.fillStyle = "#000";
    g.fillRect(0, 0, tv.canvas.width, tv.canvas.height);
    g.drawImage(img, (tv.canvas.width - w * k) / 2, (tv.canvas.height - h * k) / 2, w * k, h * k);
    tv.fresh = true;
    this.requestRender();
  }

  /** Feed: the card draws the whole screen (the real TV's now-playing card). */
  drawTvFeed(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const tv = this.tv;
    if (!tv?.feed) return;
    draw(tv.canvas.getContext("2d")!, tv.canvas.width, tv.canvas.height);
    tv.fresh = true;
    this.requestRender();
  }

  /** Feed: a dark screen with a status line (connecting, no signal…). */
  setTvMessage(text: string) {
    const tv = this.tv;
    if (!tv?.feed) return;
    const g = tv.canvas.getContext("2d")!;
    g.fillStyle = "#05070a";
    g.fillRect(0, 0, tv.canvas.width, tv.canvas.height);
    g.fillStyle = "#9aa3ad";
    g.font = "28px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, tv.canvas.width / 2, tv.canvas.height / 2);
    tv.fresh = true;
    this.requestRender();
  }

  stopTv() {
    const tv = this.tv;
    if (!tv) return;
    for (const m of [tv.screen, ...tv.spill]) {
      this.scene.remove(m);
      m.geometry.dispose();
      (m.material as Material).dispose();
    }
    tv.tex.dispose();
    tv.mini?.tex.dispose();
    tv.canvas.width = tv.canvas.height = 0;
    tv.small.width = tv.small.height = 0;
    this.tv = undefined;
    this.requestRender();
  }

  /** Pixel style: the screen shows the picture as a coarse mosaic of its colours (else the full canvas). */
  private tvMosaic(on: boolean) {
    const tv = this.tv;
    if (!tv) return;
    const mat = tv.screen.material as MeshBasicMaterial;
    if (on && !tv.mini) {
      const canvas = document.createElement("canvas");
      canvas.width = 16;
      canvas.height = 9;
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.minFilter = tex.magFilter = NearestFilter;
      tex.generateMipmaps = false;
      tv.mini = { canvas, tex };
      canvas.getContext("2d")!.drawImage(tv.canvas, 0, 0, 16, 9);
    }
    mat.map = on && tv.mini ? tv.mini.tex : tv.tex;
    mat.needsUpdate = true;
  }

  get tvShow(): string | null {
    return this.tv?.id ?? null;
  }

  /** ~20 fps while a show plays (one frame when still); spill follows the picture's average color. */
  private updateTv(now: number): { draw: boolean; keep: boolean } {
    const tv = this.tv;
    if (!tv) return { draw: false, keep: false };
    if (tv.feed) {
      // frames arrive from the card (each one requests a render); nothing to animate in between
      if (!tv.fresh) return { draw: false, keep: false };
      tv.fresh = false;
    } else {
      if (tv.still && tv.frame > 0) return { draw: false, keep: false };
      if (!shouldRenderFrame(now, tv.last, 20)) return { draw: false, keep: true };
      tv.last = now;
      drawShow(tv.id, tv.canvas.getContext("2d")!, tv.still ? 3.3 : (now - tv.start) / 1000);
    }
    tv.tex.needsUpdate = true;
    if (tv.mini) {
      const g = tv.mini.canvas.getContext("2d")!;
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(tv.canvas, 0, 0, tv.mini.canvas.width, tv.mini.canvas.height);
      tv.mini.tex.needsUpdate = true;
    }
    if (tv.frame++ % 3 === 0) {
      const sg = tv.small.getContext("2d", { willReadFrequently: true })!;
      sg.drawImage(tv.canvas, 0, 0, 8, 8);
      let data: Uint8ClampedArray;
      try {
        data = sg.getImageData(0, 0, 8, 8).data;
      } catch {
        // a cross-origin picture tainted the canvas: no spill color (the screen still shows)
        return { draw: true, keep: !tv.still && !tv.feed };
      }
      const rgb = averageColor(data);
      const c = new Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, SRGBColorSpace);
      const lum = Math.max(rgb[0], rgb[1], rgb[2]) / 255;
      tv.spill.forEach((m, i) => {
        const mat = m.material as MeshBasicMaterial;
        mat.color.copy(c);
        mat.opacity = Math.min(0.9, (i ? 0.45 : 0.6) * (0.4 + lum));
      });
      this.onTvColor?.(rgb);
    }
    return { draw: true, keep: !tv.still && !tv.feed };
  }

  /** Fill (hemisphere) light: softer at night so the real lights pop, brighter by day, cool when the room is dark (see daylight.ts). */
  setFill(intensity: number, cool = 0, night = false) {
    if (this.bright) return this.applyBright(); // an even light: day or night, not how many lamps are on
    this.hemi.intensity = intensity;
    const c = FILL_COLORS[night ? "night" : "day"];
    this.hemi.color.set(c.sky).lerp(FILL_COOL.set(c.skyDark), cool);
    this.hemi.groundColor.set(c.ground).lerp(FILL_COOL.set(c.groundDark), cool);
    this.requestRender();
  }

  /** Smoothly frames the given lights (all lit ones when the list is empty). Returns false if nothing to frame. */
  focusLights(entities: string[], tight = false): boolean {
    const pts = entities.map((e) => this.rigs.get(e)?.anchor).filter((v): v is Vector3 => !!v);
    if (!pts.length) return false;
    const c = new Vector3();
    pts.forEach((p) => c.add(p));
    c.divideScalar(pts.length);
    let r = 0;
    pts.forEach((p) => (r = Math.max(r, p.distanceTo(c))));
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    // distances are for the 3D lens (40°): the top view's narrow one needs to stand further back for the same framing
    const lens = this.top ? Math.tan((40 * Math.PI) / 360) / Math.tan((this.baseFov * Math.PI) / 360) : 1;
    const dist = Math.max(tight ? VIEW_MIN : 3.2, Math.min(this.controls.maxDistance, (r + 0.8) * 2.4 * lens));
    const target = c.clone().setY(Math.max(0.4, c.y * 0.7));
    this.flyTo(target.clone().addScaledVector(dir, dist), target, 900);
    return true;
  }

  private flyTo(pos: Vector3, target: Vector3, ms = 450) {
    this.dropClose();
    this.stopView();
    this.tween = { from: this.camera.position.clone(), to: pos, tFrom: this.controls.target.clone(), tTo: target, start: this.now(), ms };
    this.requestRender();
  }

  resetView() {
    this.dropClose();
    this.stopView();
    this.tween = {
      from: this.camera.position.clone(),
      to: this.homePosition(),
      tFrom: this.controls.target.clone(),
      tTo: this.homeLook().clone(),
      start: this.now(),
    };
    this.requestRender();
  }

  /**
   * Openings open in the rain (rain-alert.ts): an amber frame around each one and an amber glow on the floor in front
   * of it, so it reads in 3D and from above. `pulse`: a short swell every ALERT_EVERY_MS (the loop runs only during
   * the swell); `steady`: still amber (Modo ahorro, reduced motion). An empty list removes it all.
   */
  setRainAlerts(refs: readonly OpeningRef[], motion: "pulse" | "steady") {
    const key = refs.map((r) => `${r.wall}:${r.index}`).join(",");
    if (this.alerts && this.alerts.key === key && this.alerts.motion === motion) return;
    this.clearAlerts();
    if (!refs.length) return this.requestRender();
    const group = new Group();
    const mats: { m: MeshBasicMaterial; base: number }[] = [];
    const amber = new Color(0xffa31a);
    for (const r of refs) {
      const o = this.room.walls[r.wall]?.[r.index];
      if (!o) continue;
      const along = r.wall === "north" || r.wall === "south";
      // room coordinates of a point on this wall (u along it, v up, d into the room)
      const at = (u: number, v: number, d: number) =>
        r.wall === "north" ? this.w(u, d, v) : r.wall === "south" ? this.w(u, this.D - d, v) : r.wall === "east" ? this.w(this.L - d, u, v) : this.w(d, u, v);
      const frameMat = new MeshBasicMaterial({ color: amber, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false });
      mats.push({ m: frameMat, base: 0.8 });
      const bar = (u0: number, u1: number, v0: number, v1: number) => {
        const w = Math.max(0.025, u1 - u0);
        const h = Math.max(0.025, v1 - v0);
        const g = along ? new BoxGeometry(w, h, 0.12) : new BoxGeometry(0.12, h, w);
        const m = new Mesh(g, frameMat);
        m.position.copy(at((u0 + u1) / 2, (v0 + v1) / 2, 0.02));
        m.raycast = () => {};
        group.add(m);
      };
      const e = 0.025;
      bar(o.u0 - e, o.u1 + e, o.v1, o.v1 + e);
      bar(o.u0 - e, o.u1 + e, Math.max(0, o.v0 - e), o.v0);
      bar(o.u0 - e, o.u0, o.v0, o.v1);
      bar(o.u1, o.u1 + e, o.v0, o.v1);
      // the glow on the floor in front of it
      const poolMat = new MeshBasicMaterial({ map: this.glowTex, color: amber, transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
      mats.push({ m: poolMat, base: 0.95 });
      const w = o.u1 - o.u0 + 0.8;
      const g = new PlaneGeometry(along ? w : 1.4, along ? 1.4 : w);
      g.rotateX(-Math.PI / 2);
      const pool = new Mesh(g, poolMat);
      pool.position.copy(at((o.u0 + o.u1) / 2, 0.014, 0.45));
      pool.raycast = () => {};
      group.add(pool);
    }
    this.scene.add(group);
    this.alerts = { group, mats, key, motion, pulse: -Infinity };
    this.applyAlertLevel(motion === "pulse" ? pulseLevel(Number.POSITIVE_INFINITY) : 1);
    if (motion === "pulse") {
      const start = () => {
        if (!this.alerts) return;
        this.alerts.pulse = this.now();
        this.requestRender();
      };
      start();
      this.alerts.timer = setInterval(start, ALERT_EVERY_MS);
    }
    this.requestRender();
  }

  private applyAlertLevel(level: number) {
    for (const { m, base } of this.alerts?.mats ?? []) m.opacity = base * level;
  }

  private updateAlerts(now: number): { draw: boolean; keep: boolean } {
    const a = this.alerts;
    if (!a || a.motion !== "pulse") return { draw: false, keep: false };
    const ms = now - a.pulse;
    if (ms > ALERT_PULSE_MS + 50) return { draw: false, keep: false };
    this.applyAlertLevel(pulseLevel(ms));
    return { draw: true, keep: ms <= ALERT_PULSE_MS };
  }

  private clearAlerts() {
    const a = this.alerts;
    if (!a) return;
    clearInterval(a.timer);
    a.group.removeFromParent();
    disposeTree(a.group);
    this.alerts = undefined;
  }

  /**
   * Consumo (power.ts): a faint ring on the floor under each light or device that draws power, stronger with the
   * watts (`level` 0..1); entities left out lose theirs. Static: nothing animates.
   */
  setPowerRings(list: readonly { entity: string; level: number }[]) {
    const want = new Map(list.filter((x) => x.level > 0).map((x) => [x.entity, x.level]));
    for (const [e, m] of this.powerRings) {
      if (want.has(e)) continue;
      m.removeFromParent();
      (m.material as Material).dispose();
      this.powerRings.delete(e);
    }
    const anchors = new Map(this.devices.anchors());
    for (const [e, level] of want) {
      const at = this.rigs.get(e)?.anchor ?? anchors.get(e);
      if (!at) continue;
      let m = this.powerRings.get(e);
      if (!m) {
        this.powerGeo ??= new RingGeometry(0.215, 0.25, 48).rotateX(-Math.PI / 2);
        m = new Mesh(this.powerGeo, new MeshBasicMaterial({ color: 0xff7a45, transparent: true, depthWrite: false, toneMapped: false }));
        m.raycast = () => {};
        this.scene.add(m);
        this.powerRings.set(e, m);
      }
      // under it, moved off the walls so the ring stays whole
      const r = 0.25 * (1 + level * 1.2);
      m.position.set(Math.max(-this.L / 2 + r, Math.min(this.L / 2 - r, at.x)), 0.012, Math.max(-this.D / 2 + r, Math.min(this.D / 2 - r, at.z)));
      m.scale.setScalar(1 + level * 1.2);
      (m.material as MeshBasicMaterial).opacity = 0.12 + 0.4 * level;
    }
    this.requestRender();
  }

  /**
   * Temperatura por zona (temp-field.ts): `px` (RGBA, cols × rows, north row first) on a plane over the whole floor,
   * smoothed by the texture's filtering; null removes it. Drawn once per change (the card rebuilds it only when a
   * rounded temperature changes).
   */
  setTempField(field: { cols: number; rows: number; px: Uint8ClampedArray } | null) {
    if (!field) {
      if (this.tempField) {
        this.tempField.mesh.removeFromParent();
        this.tempField.mesh.geometry.dispose();
        (this.tempField.mesh.material as Material).dispose();
        this.tempField.tex.dispose();
        this.tempField = undefined;
        this.requestRender();
      }
      return;
    }
    let f = this.tempField;
    if (!f || f.canvas.width !== field.cols || f.canvas.height !== field.rows) {
      this.setTempField(null);
      const canvas = document.createElement("canvas");
      canvas.width = field.cols;
      canvas.height = field.rows;
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.minFilter = LinearFilter;
      tex.magFilter = LinearFilter;
      const g = new PlaneGeometry(this.L, this.D);
      g.rotateX(-Math.PI / 2);
      const mesh = new Mesh(g, new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
      mesh.position.set(0, 0.003, 0);
      mesh.raycast = () => {};
      this.scene.add(mesh);
      f = this.tempField = { mesh, canvas, tex };
    }
    const g2 = f.canvas.getContext("2d");
    if (g2) g2.putImageData(new ImageData(new Uint8ClampedArray(field.px), field.cols, field.rows), 0, 0);
    f.tex.needsUpdate = true;
    this.requestRender();
  }

  /**
   * view_mode: top. On: the camera flies (~600 ms, a jump with `reduced`) straight above the room's centre with a
   * narrow field of view, north of the plan up; the orbit stops (drag pans, pinch / wheel zoom). The walls stay
   * (the camera is inside their planes), the ceiling is cut away (the camera is above it). Off: back to where the
   * 3D view was. Picking, gestures, markers and the reframing around panels work the same in both.
   */
  setTopView(on: boolean, reduced = false) {
    if (on === this.top) return;
    this.dropClose();
    this.stopView();
    if (on) {
      this.topSaved = { pos: this.camera.position.clone(), target: this.controls.target.clone(), moved: this.userMoved };
      this.top = true;
      this.setAutoRotate(false);
      this.controls.enableRotate = false;
      this.controls.minPolarAngle = 0;
      this.controls.screenSpacePanning = false;
      this.controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
      this.controls.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_PAN };
      this.userMoved = false;
    } else {
      this.top = false;
      this.controls.enableRotate = true;
      this.controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
      this.controls.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };
      // minPolarAngle comes back once the camera is off the vertical (see tick), or controls.update() would jump
    }
    const fov = this.fovFor(this.camera.aspect);
    this.baseFov = fov;
    this.controls.minDistance = on ? this.H + 0.8 : ROOM_MIN;
    this.controls.zoomToCursor = !on;
    this.controls.maxDistance = Math.max(13, this.homeDistance() * 1.4);
    this.camera.far = Math.max(60, this.homeDistance() + 20);
    this.devices.setTopView(on);
    const saved = !on ? this.topSaved : undefined;
    if (!on) this.topSaved = undefined;
    const to = saved?.moved ? saved.pos : this.homePosition();
    const tTo = saved?.moved ? saved.target : this.homeLook().clone();
    if (!on) this.userMoved = !!saved?.moved;
    if (reduced) {
      this.tween = null;
      this.camera.position.copy(to);
      this.controls.target.copy(tTo);
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
    } else {
      this.tween = { from: this.camera.position.clone(), to, tFrom: this.controls.target.clone(), tTo, start: this.now(), ms: 600, fovFrom: this.camera.fov, fovTo: fov };
    }
    this.requestRender();
  }

  get topView(): boolean {
    return this.top;
  }

  /** The field of view for an aspect ratio: the top view's narrow one, or the 3D one (wider on a phone). */
  private fovFor(aspect: number): number {
    return this.top ? topFov(aspect) : aspect < 1 ? 52 : 40;
  }

  /** The point the home framing looks at: the room's centre on the floor in the top view, the room's camera target in 3D. */
  private homeLook(): Vector3 {
    return this.top ? this.topTarget : this.homeTarget;
  }

  /**
   * Keeps the room in the part of the card that panels leave free (`insets`, CSS px from each edge): the
   * projection is shifted (setViewOffset) and zoomed out so the room fits there. The camera itself does not
   * move, so orbiting, picking and the markers stay consistent. All zero: the plain full-card view. A short
   * tween, or a jump when `instant` (reduced motion).
   */
  setFrameInsets(insets: FrameInsets, instant = false) {
    this.frameInsets = { ...insets };
    const to = frameFor(this.width, this.height, insets);
    if (to.x === this.frameTo.x && to.y === this.frameTo.y && to.zoom === this.frameTo.zoom) return;
    this.frameTo = to;
    this.frameFrom = instant ? undefined : { ...this.frame, start: this.now() };
    if (instant) this.applyFrame(to);
    this.requestRender();
  }

  private applyFrame(f: { x: number; y: number; zoom: number }) {
    this.frame = { ...f };
    if (f.x === 0 && f.y === 0) this.camera.clearViewOffset();
    else this.camera.setViewOffset(this.width, this.height, f.x, f.y, this.width, this.height);
    this.camera.zoom = f.zoom;
    this.camera.updateProjectionMatrix();
  }

  /** Advances the reframing tween (~260 ms). */
  private updateFrame(now: number): boolean {
    const from = this.frameFrom;
    if (!from) return false;
    const k = Math.min(1, (now - from.start) / 260);
    const e = 1 - Math.pow(1 - k, 3);
    const to = this.frameTo;
    this.applyFrame(k >= 1 ? to : { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, zoom: from.zoom + (to.zoom - from.zoom) * e });
    if (k >= 1) this.frameFrom = undefined;
    return true;
  }

  setSize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.sizePixel();
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.camera.aspect = width / height;
    // narrow (phone) viewports need a wider field of view to keep the whole room in frame
    this.baseFov = this.fovFor(width / height);
    if (!this.view && !this.tween?.fovTo) this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    // the view offset is in pixels of the old size: recompute it (no tween)
    this.frameTo = frameFor(width, height, this.frameInsets);
    this.frameFrom = undefined;
    this.applyFrame(this.frameTo);
    this.controls.maxDistance = Math.max(13, this.homeDistance() * 1.4);
    this.camera.far = Math.max(60, this.homeDistance() + 20);
    this.camera.updateProjectionMatrix();
    if (this.close) this.fitClose();
    else if (!this.userMoved && !this.tween) {
      this.camera.position.copy(this.homePosition());
      this.controls.target.copy(this.homeLook());
      this.controls.update();
    }
    this.requestRender();
  }

  setVisible(v: boolean) {
    this.visible = v;
    if (v) this.requestRender();
    else if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  requestRender() {
    this.dirty = true;
    this.schedule();
  }

  /**
   * The video mode: every animation reads this clock instead of performance.now() (undefined gives it back), so a
   * frame depends on the time it is asked for, not on when it is drawn.
   */
  setClock(clock: (() => number) | undefined) {
    this.clock = clock;
    this.lastFrame = -Infinity;
  }

  /** Draws a frame now, synchronously (the video mode's seek), whatever the frame cap and the loop are doing. */
  renderNow() {
    if (this.disposed) return;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.dirty = true;
    this.lastFrame = -Infinity;
    // the clock may have jumped back (a seek to an earlier time): no ~30 fps throttle may hold this frame back
    this.fadeLast = this.burstLast = this.ambienceLast = -Infinity;
    this.devices.resetThrottle();
    this.residents?.resetThrottle();
    // walls fade in steps per frame as the camera moves: settled at once, so the frame does not depend on the path
    for (let i = 0; i < 60 && this.updateWalls(); i++);
    this.tick();
  }

  /** «Grabar video»: a frame every animation frame while on (and visible), for the recorder; off goes back to on demand. */
  setContinuous(on: boolean) {
    this.continuous = on;
    if (on) this.requestRender();
  }

  /**
   * The 3D view's home framing turned `deg` degrees around the room's vertical axis, at once (no move, no damping
   * left over): the video mode's camera presets. Nothing in the top view.
   */
  setHomeAngle(deg: number) {
    if (this.top) return;
    this.dropClose();
    this.stopView();
    this.tween = null;
    this.frameFrom = undefined;
    const look = this.homeLook().clone();
    const off = this.homePosition().sub(this.homeTarget).applyAxisAngle(new Vector3(0, 1, 0), (deg * Math.PI) / 180);
    this.camera.position.copy(this.homeTarget).add(off);
    this.controls.target.copy(look);
    this.controls.update();
    this.requestRender();
  }

  /**
   * The video mode's shot (camera-path.ts shotPose): the home framing turned, tilted and pulled toward the middle of
   * `focus` (lights, devices; unknown ones are skipped), set at once like setHomeAngle. Nothing in the top view.
   */
  setShot(shot: ShotInput & { focus?: readonly string[] }) {
    if (this.top) return;
    this.dropClose();
    this.stopView();
    this.tween = null;
    this.frameFrom = undefined;
    const anchors = new Map(this.devices.anchors());
    const pts = (shot.focus ?? []).map((e) => this.rigs.get(e)?.anchor ?? anchors.get(e)).filter((v): v is Vector3 => !!v);
    const c = pts.length ? pts.reduce((a, p) => a.add(p), new Vector3()).divideScalar(pts.length) : null;
    const v3 = (v: Vector3): Vec3 => [v.x, v.y, v.z];
    const p = shotPose(v3(this.homePosition()), v3(this.homeLook()), c && v3(c), shot, Math.max(this.controls.minDistance + 0.2, 3.2));
    this.camera.position.set(...p.pos);
    this.controls.target.set(...p.target);
    this.controls.update();
    this.requestRender();
  }

  dispose() {
    this.disposed = true;
    this.close = undefined;
    if (this.raf) cancelAnimationFrame(this.raf);
    clearTimeout(this.resumeTimer);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointercancel", this.onCancel);
    this.canvas.removeEventListener("pointerdown", this.onGestureDown, { capture: true });
    this.canvas.removeEventListener("pointermove", this.onGestureMove, { capture: true });
    this.canvas.removeEventListener("pointerup", this.onGestureUp, { capture: true });
    this.canvas.removeEventListener("pointercancel", this.onGestureCancel, { capture: true });
    this.endGesture();
    this.clearHold();
    this.controls.dispose();
    for (const fx of this.ambience.values()) {
      this.scene.remove(fx.object);
      fx.dispose();
    }
    this.ambience.clear();
    this.endPrintJob();
    this.stopTv();
    this.endLive();
    this.setResidents([], []);
    this.setSeason(null);
    this.setPawn(null);
    this.setSelected(null);
    this.clearBursts();
    this.devices.dispose();
    this.sleigh?.dispose();
    this.pixel?.dispose();
    this.blueprint?.dispose();
    this.ringTex?.dispose();
    this.clearAlerts();
    this.setPowerRings([]);
    this.powerGeo?.dispose();
    this.setTempField(null);
    this.setSunPatches([], [0, 0, 0], 0);
    this.setWindowGlow([], [0, 0, 0]);
    this.setWallLight(false);
    // the room materials not in use right now (disposeTree frees the ones in the scene)
    for (const s of this.surfaces) (this.lambertOf(s) ? s.std : s.lam)?.dispose();
    disposeTree(this.scene);
    this.glowTex.dispose();
    this.floorTex.dispose();
    clearInterval(this.clockTimer);
    this.clocks.forEach((t) => t.dispose());
    this.zoneTex.dispose();
    this.aoTex.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  /** Distance that keeps the whole room in frame for the current aspect ratio. */
  private homeDistance(): number {
    if (this.top) return topDistance({ length: this.L, depth: this.D, height: this.H, wall: T }, this.camera.aspect, this.baseFov);
    if (this.room.camera.fit === "room") return this.roomFitDistance();
    const vfov = (this.baseFov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    return (this.room.camera.radius / Math.sin(Math.min(vfov, hfov) / 2)) * (this.camera.aspect < 0.85 ? 1.02 : 0.9);
  }

  /** camera.fit: room — the nearest distance at which every corner of the room box (walls included) is in frame. */
  private roomFitDistance(): number {
    const dir = this.camera.aspect < 0.85 ? this.homeDirTall : this.homeDirWide;
    const cam = this.camera.clone();
    cam.fov = this.baseFov;
    cam.updateProjectionMatrix();
    const m = T + 0.05;
    const corners: Vector3[] = [];
    for (const x of [-m, this.L + m]) for (const y of [-m, this.D + m]) for (const z of [0, this.H]) corners.push(this.w(x, y, z));
    const fits = (d: number) => {
      cam.position.copy(this.homeTarget).addScaledVector(dir, d);
      cam.lookAt(this.homeTarget);
      cam.updateMatrixWorld();
      return corners.every((c) => {
        const p = c.clone().project(cam);
        return p.z < 1 && Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.9;
      });
    };
    let lo = 1, hi = 60;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }

  private homePosition(): Vector3 {
    // straight down; a hair to the south so OrbitControls keeps north up (looking exactly along its up axis is undefined)
    if (this.top) return this.topTarget.clone().add(new Vector3(0, this.homeDistance(), 1e-3));
    const dir = this.camera.aspect < 0.85 ? this.homeDirTall : this.homeDirWide;
    return this.homeTarget.clone().addScaledVector(dir, this.homeDistance());
  }

  // ---------- render loop ----------

  private schedule() {
    if (!this.raf && this.visible && !this.disposed) this.raf = requestAnimationFrame(this.tick);
  }

  /**
   * "Modo ahorro": caps every animation of this loop (orbit, fades, camera moves, effects, print) at
   * `fps` and the pixel ratio at 1, and the room surfaces use Lambert materials. Off restores all of it.
   */
  setPowerSaving(on: boolean) {
    this.fpsCap = on ? 30 : null;
    this.setLambert(on);
    this.saving = on;
    if (this.close) this.close.sharp = this.sharpness();
    this.applyRatio();
    this.requestRender();
  }

  /** How many pixels are drawn for each of the card's: fewer in Modo ahorro, more beside a resident on a phone. */
  private applyRatio() {
    const ratio = this.saving ? 1 : this.close && this.close.phase !== "out" ? this.close.sharp.ratio : this.basePixelRatio;
    if (ratio === this.renderer.getPixelRatio()) return;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.sizePixel();
    this.dirty = true;
  }

  /** Rendered frames in the last second (debug, read by the harness). */
  get debugFps(): number {
    return this.meter.fps(this.now());
  }

  /** The last frame's cost (debug, read by the harness): draw calls and triangles of the scene pass, and the pixel target. */
  get debugStats(): { calls: number; triangles: number; buffer: [number, number]; pixel?: { w: number; h: number; block: number }; blueprint?: { on: boolean } } {
    return {
      ...this.lastStats,
      buffer: [this.canvas.width, this.canvas.height],
      ...(this.pixel ? { pixel: this.pixel.size } : {}),
      ...(this.blueprint ? { blueprint: { on: this.blueprintOn } } : {}),
    };
  }

  /**
   * style: blueprint («Plano técnico», see blueprint.ts): the room drawn as a technical drawing. Applied at render
   * time, so the scene's own materials never change; built the first time it is turned on and kept until dispose.
   * The pixel style, when on, wins (it draws through its own pass).
   */
  setBlueprint(on: boolean) {
    if (on === this.blueprintOn) return;
    this.blueprintOn = on;
    if (on && !this.blueprint) this.blueprint = new BlueprintStyle(this.L, this.D);
    this.requestRender();
  }

  /**
   * EXPERIMENTAL pixel-art look (experimental_style: pixel): the scene goes through PixelPass, thin poles get
   * thicker and the TV shows a mosaic of its picture. Off frees all of it.
   */
  setPixelStyle(on: boolean) {
    if (on === !!this.pixel) return;
    if (on) {
      this.pixel = new PixelPass();
      this.sizePixel();
    } else {
      this.pixel?.dispose();
      this.pixel = undefined;
    }
    this.scene.traverse((o) => {
      if (o.userData.thin) o.scale.set(on ? PIXEL_THIN : 1, 1, on ? PIXEL_THIN : 1);
    });
    this.tvMosaic(on);
    this.requestRender();
  }

  private sizePixel() {
    this.pixel?.setSize(this.canvas.width, this.canvas.height, this.width, this.renderer.getPixelRatio());
  }

  private tick = () => {
    this.raf = 0;
    // frame cap: too early -> try again next frame, without advancing anything (all motion is time-based)
    if (!shouldRenderFrame(this.now(), this.lastFrame, this.fpsCap)) {
      if (this.visible && !this.disposed) this.raf = requestAnimationFrame(this.tick);
      return;
    }
    let animating = false;
    if (this.tween) {
      const t = Math.min(1, (this.now() - this.tween.start) / (this.tween.ms ?? 450));
      const e = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.tween.from, this.tween.to, e);
      this.controls.target.lerpVectors(this.tween.tFrom, this.tween.tTo, e);
      if (this.tween.fovTo !== undefined) {
        this.camera.fov = (this.tween.fovFrom ?? this.camera.fov) + (this.tween.fovTo - (this.tween.fovFrom ?? this.camera.fov)) * e;
        this.camera.updateProjectionMatrix();
      }
      if (t >= 1) this.tween = null;
      animating = true;
    }
    if (this.close && !this.clock) {
      const at = this.now();
      if (this.lastTick !== undefined && this.close.phase !== "out" && this.close.sharp.push(at - this.lastTick)) this.applyRatio();
      this.lastTick = at;
    }
    // a pinch may go no nearer than ROOM_MIN again once the camera has left a close-up
    if (!this.close && !this.top && !this.tween && !this.view && !this.print?.camera && this.controls.minDistance !== ROOM_MIN) this.controls.minDistance = ROOM_MIN;
    // back from the top view: the orbit's lowest polar angle returns once no move is running
    if (!this.top && !this.tween && !this.view && this.controls.minPolarAngle !== MIN_POLAR) this.controls.minPolarAngle = MIN_POLAR;
    const view = this.updateView(this.now());
    const printing = this.updatePrint(this.now());
    const tvf = this.updateTv(this.now());
    const lvf = this.updateLive(this.now());
    const res = this.residents?.update(this.now()) ?? { draw: false, keep: false };
    const fades = this.updateFades(this.now());
    const bursts = this.updateBursts(this.now());
    const devs = this.devices.tick(this.now());
    const halos = this.updatePulseHalos(this.now());
    const sleigh = this.sleigh?.update(this.now()) ?? { draw: false, keep: false };
    const deer = this.devices.reindeerWave(this.sleigh?.waveK(this.now()), this.now());
    const alerts = this.updateAlerts(this.now());
    if (this.updateFrame(this.now())) animating = true;
    const moved = this.close ? this.updateClose(this.now()) : this.controls.update();
    const soft = this.updateSoftLight(this.now());
    const fading = this.updateWalls();
    this.syncAmbienceLights();
    const amb = this.animateAmbience(this.now());
    if (moved || fading || animating || alerts.draw || amb.drew || view.draw || fades.draw || bursts.draw || devs.draw || halos || sleigh.draw || deer || printing.draw || tvf.draw || lvf.draw || res.draw || soft || this.dirty) {
      this.dirty = false;
      if (this.pixel) {
        this.pixel.render(this.renderer, this.scene, this.camera);
        this.lastStats = this.pixel.stats;
      } else if (this.blueprintOn && this.blueprint) {
        this.blueprint.render(this.renderer, this.scene, this.camera, this.controls.target);
        this.lastStats = { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles };
      } else {
        this.renderer.render(this.scene, this.camera);
        this.lastStats = { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles };
      }
      this.lastFrame = this.now();
      this.meter.push(this.lastFrame);
      this.onFrame?.(this.projectMarkers());
      this.onRendered?.(this.canvas);
      this.checkAway();
    }
    if (this.close && this.close.phase !== "out") this.closeRest();
    if (this.continuous) this.dirty = true;
    if (this.continuous || moved || fading || animating || alerts.keep || amb.animating || view.keep || fades.keep || bursts.keep || devs.keep || sleigh.keep || printing.keep || tvf.keep || lvf.keep || res.keep || soft || (this.autoRotate && this.controls.autoRotate)) this.schedule();
    if (!this.raf) this.lastTick = undefined; // the pause until the next frame is not a slow one
  };

  /** Tells the card when the camera is away from its home framing (a few cm of slack). */
  private checkAway() {
    if (!this.onAwayChange) return;
    const away = this.camera.position.distanceTo(this.homePosition()) > 0.2 || this.controls.target.distanceTo(this.homeLook()) > 0.1;
    if (away === this.away) return;
    this.away = away;
    this.onAwayChange(away);
  }

  private projectMarkers(): MarkerPosition[] {
    const out: MarkerPosition[] = [];
    const v = new Vector3();
    const target = this.controls.target;
    const zoom = this.camera.position.distanceTo(target);
    const proj = (entity: string, at: Vector3, opacity: number) => {
      v.copy(at).project(this.camera);
      out.push({ entity, x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height, visible: v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05, opacity });
    };
    for (const [entity, rig] of this.rigs) proj(entity, rig.anchor, markerOpacity(rig.anchor.distanceTo(target), zoom));
    for (const [e, a] of this.zoneAnchors) proj(`zone:${e}`, a, 1);
    for (const sr of this.sensors) proj(sr.id, sr.anchor, markerOpacity(sr.anchor.distanceTo(target), zoom));
    for (const [e, a] of this.devices.anchors()) proj(e, a, markerOpacity(a.distanceTo(target), zoom));
    if (this.tvHit && this.tvAnchor) proj("tv", this.tvAnchor, markerOpacity(this.tvAnchor.distanceTo(target), zoom));
    return out;
  }

  private clampTarget() {
    const t = this.controls.target;
    t.x = Math.max(-this.L / 2, Math.min(this.L / 2, t.x));
    t.y = Math.max(0, Math.min(this.H, t.y));
    t.z = Math.max(-this.D / 2, Math.min(this.D / 2, t.z));
  }

  /** Walls between the camera and the room fade out (cutaway). Returns true while a fade is running. */
  private updateWalls(): boolean {
    let running = false;
    const cam = this.camera.position;
    for (const w of this.walls) {
      const along = w.axis === "x" ? cam.x : w.axis === "y" ? cam.y : cam.z;
      const outside = (along - w.plane) * (w.axis === "x" ? w.normal.x : w.axis === "y" ? w.normal.y : w.normal.z) > 0;
      const target = outside ? (w.outsideFade ?? 0.07) : 1;
      if (Math.abs(w.fade - target) < 0.01) {
        if (w.fade !== target) {
          w.fade = target;
          this.applyFade(w);
        }
        continue;
      }
      w.fade += (target - w.fade) * 0.25;
      this.applyFade(w);
      running = true;
    }
    return running;
  }

  private applyFade(w: WallRig) {
    if (w.name !== "ceiling") this.devices?.wallFade(w.name, w.fade);
    const decals = this.wallLight?.groups.get(w.name);
    if (decals) decals.visible = w.fade > 0.5;
    const sun = w.name !== "ceiling" ? this.sun?.meshes.get(w.name) : undefined;
    if (sun) sun.visible = w.fade > 0.5;
    for (const m of w.meshes ?? []) m.visible = w.fade > 0.01;
    for (const { m, base } of w.mats) {
      m.opacity = base * w.fade;
      m.transparent = m.opacity < 0.999;
      m.depthWrite = w.fade > 0.5;
    }
  }

  // ---------- gestures on a lamp (gestures.ts): vertical drag = brightness, held = panel, sideways = orbit ----------

  private onGestureDown = (e: PointerEvent) => {
    if (this.replaying || this.close) return; // beside a resident every finger is the camera's
    const g = this.gesture;
    if (g) {
      // a second finger while the first is undecided: it is a pinch or a two-finger turn, for the orbit; once the
      // first is a brightness drag (or held), other fingers are ignored (the room must not turn under the drag)
      if (e.pointerId !== g.id && g.kind === "pending") this.handOff();
      else if (e.pointerId !== g.id) e.stopImmediatePropagation();
      return;
    }
    if (!e.isPrimary || e.button > 0 || !this.controls.enabled || !this.dragTarget) return;
    const entity = this.fixtureAt(e.clientX, e.clientY);
    if (!entity || !this.dragTarget(entity)) return;
    this.startGesture(e, entity);
  };

  /**
   * A press that began on something drawn over the canvas (a lamp's marker) and belongs to this lamp: it becomes the
   * same pending gesture as a press on the lamp itself (tap, long press or brightness drag; the canvas captures the
   * pointer). False when it can't (another gesture running, orbit disabled, not a lamp the drag may change).
   */
  beginGesture(e: PointerEvent, entity: string): boolean {
    if (this.replaying || this.close || this.gesture || !e.isPrimary || e.button > 0 || !this.controls.enabled || !this.dragTarget?.(entity)) return false;
    this.startGesture(e, entity);
    return true;
  }

  private startGesture(e: PointerEvent, entity: string) {
    // the orbit does not start (it may get this press back, see handOff); the plain tap handler neither
    e.stopImmediatePropagation();
    this.clearHold();
    this.down = null;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* not capturable (synthetic): moves still come while over the canvas */
    }
    const ng: NonNullable<typeof this.gesture> = { id: e.pointerId, entity, x: e.clientX, y: e.clientY, t: this.now(), type: e.pointerType, kind: "pending" };
    ng.timer = setTimeout(() => {
      if (this.gesture !== ng || ng.kind !== "pending") return;
      ng.kind = "held";
      this.onPick?.(entity, true);
    }, LONG_PRESS_MS);
    this.gesture = ng;
  }

  private onGestureMove = (e: PointerEvent) => {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (g.kind === "pending") {
      const k = classifyDrag(dx, dy);
      if (k === "pending") return;
      clearTimeout(g.timer);
      if (k === "orbit") return this.handOff();
      g.kind = "brightness";
      this.onDragBrightness?.(g.entity, "start", dy);
    }
    if (g.kind === "brightness") {
      e.stopImmediatePropagation();
      this.onDragBrightness?.(g.entity, "move", dy);
    }
  };

  private onGestureUp = (e: PointerEvent) => {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    e.stopImmediatePropagation();
    this.endGesture();
    if (g.kind === "brightness") this.onDragBrightness?.(g.entity, "end", e.clientY - g.y);
    else if (g.kind === "pending" && this.now() - g.t <= 600 && !this.onTap?.(e.clientX, e.clientY)) this.onPick?.(g.entity, false, multiKey(e));
  };

  private onGestureCancel = (e: PointerEvent) => {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    this.endGesture();
    if (g.kind === "brightness") this.onDragBrightness?.(g.entity, "end", 0);
  };

  private endGesture() {
    const g = this.gesture;
    if (!g) return;
    clearTimeout(g.timer);
    this.gesture = null;
    try {
      if (this.canvas.hasPointerCapture(g.id)) this.canvas.releasePointerCapture(g.id);
    } catch {
      /* already released */
    }
  }

  /**
   * A press on a lamp that turned out to be an orbit (a sideways drag, a second finger): OrbitControls gets the
   * held-back pointerdown now, at the place it went down, and follows the pointer from there.
   */
  private handOff() {
    const g = this.gesture;
    if (!g) return;
    this.endGesture();
    this.replaying = true;
    try {
      this.canvas.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId: g.id,
          pointerType: g.type,
          isPrimary: true,
          clientX: g.x,
          clientY: g.y,
          screenX: g.x + (window.screenX ?? 0),
          screenY: g.y + (window.screenY ?? 0),
          button: 0,
          buttons: 1,
          bubbles: true,
          cancelable: true,
          composed: true,
        }),
      );
    } finally {
      this.replaying = false;
    }
  }

  // ---------- picking (tap a fixture: raycast on pointerup, only for taps, against generous hit spheres) ----------

  private onDown = (e: PointerEvent) => {
    this.clearHold();
    this.down = { x: e.clientX, y: e.clientY, t: this.now() };
    if (!e.isPrimary || e.button > 0 || this.close) return;
    // pressed and held on a fixture without moving: a long press (opens its panel when a tap toggles it)
    const at = { x: e.clientX, y: e.clientY };
    this.holdTimer = setTimeout(() => {
      this.holdTimer = undefined;
      if (!this.down) return;
      const entity = this.fixtureAt(at.x, at.y);
      if (!entity) return;
      this.down = null; // the release is not a tap any more
      this.onPick?.(entity, true);
    }, LONG_PRESS_MS);
  };

  private onCancel = () => {
    this.clearHold();
    this.down = null;
  };

  private onMove = (e: PointerEvent) => {
    const d = this.down;
    if (d && this.holdTimer && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) this.clearHold();
  };

  private clearHold() {
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
  }

  private onUp = (e: PointerEvent) => {
    this.clearHold();
    const d = this.down;
    this.down = null;
    if (this.close) return;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || this.now() - d.t > 600) return;
    if (this.onTap?.(e.clientX, e.clientY)) return;
    const entity = this.fixtureAt(e.clientX, e.clientY);
    if (entity) this.onPick?.(entity, false, multiKey(e));
    else this.onEmptyTap?.();
  };

  /** What is drawn in the room, for a tap near a resident: lamps, devices and furniture. */
  private drawnThings(): DrawnThing[] {
    const lamps = [...this.rigs.values()].map((r) => ({ entity: r.cfg.entity, meshes: r.parts.filter((m) => m.visible) }));
    return [...lamps, ...this.devices.drawn(), { meshes: this.furnitureMeshes }];
  }

  /** The fixture under a point (client px): a light, "tv", "printer" or a resident (see picking.ts). */
  private fixtureAt(clientX: number, clientY: number): string | undefined {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets = [...this.rigs.values()].map((r) => r.hit).concat(this.devices.hits());
    if (this.tvHit) targets.push(this.tvHit);
    if (this.printerHit) targets.push(this.printerHit);
    const hit = pickEntity(this.raycaster, targets, this.residents?.targets() ?? [], () => this.drawnThings());
    if (hit) return hit;
    // a window on a cut-away wall, when nothing in the room is under the pointer
    const back = this.raycaster.intersectObjects(this.devices.fallbackHits(), false);
    return back.length ? (back[0].object.userData.entity as string) : undefined;
  }

  /**
   * "Ubicar": the room point under a tap (client px) and what it landed on. The ray leaves the room box on
   * its far side (the near walls are cut away), so a tap lands on the visible back wall, floor or ceiling;
   * furniture in front of that wins. Null when the tap misses the room.
   */
  pickSurface(clientX: number, clientY: number): { position: RoomPosition; surface: "floor" | "wall" | "ceiling" | "furniture" } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const ray = this.raycaster.ray;
    const box = new Box3(new Vector3(-this.L / 2, 0, -this.D / 2), new Vector3(this.L / 2, this.H, this.D / 2));
    const far = ray.at(200, new Vector3());
    const exit = new Ray(far, ray.direction.clone().negate()).intersectBox(box, new Vector3());
    if (!exit) return null;
    const toRoom = (w: Vector3): RoomPosition => [w.x + this.L / 2, w.z + this.D / 2, w.y];
    const hit = this.raycaster.intersectObjects(this.furnitureMeshes, false)[0];
    if (hit && hit.distance < ray.origin.distanceTo(exit)) return { position: toRoom(hit.point), surface: "furniture" };
    const eps = 0.01;
    const surface = exit.y <= eps ? "floor" : exit.y >= this.H - eps ? "ceiling" : "wall";
    return { position: toRoom(exit), surface };
  }

  // ---------- room ----------

  /**
   * Room surfaces (floor, walls, ceiling, furniture): their PBR material, and a Lambert twin in Modo ahorro (no
   * specular BRDF per light; with up to 9 point lights per pixel that is the main GPU cost) and always in the bright
   * light (`room.light: bright`, drawn like an illustration: a matte surface keeps its colour and warmth where the
   * physical one, with nothing to reflect, reads greyer at grazing angles). The twins are built the first time and
   * kept, so toggling only swaps references.
   */
  private surfaces: { mesh: Mesh; std: MeshStandardMaterial; lam?: MeshLambertMaterial }[] = [];
  private lambert = false;

  private surface<M extends Mesh>(mesh: M): M {
    const std = mesh.material;
    if (std instanceof MeshStandardMaterial) {
      const s = { mesh, std } as (typeof this.surfaces)[number];
      this.surfaces.push(s);
      if (this.lambert) this.twin(s); // a surface added while the twins are on (a rebuild)
      if (this.lambertOf(s)) mesh.material = s.lam!;
    }
    return mesh;
  }

  /** The Lambert twin of a surface, made on first use (and faded with its wall, like the original). */
  private twin(s: (typeof this.surfaces)[number]): MeshLambertMaterial {
    if (s.lam) return s.lam;
    const m = s.std;
    s.lam = new MeshLambertMaterial({
      color: m.color,
      map: m.map,
      emissive: m.emissive,
      vertexColors: m.vertexColors,
      flatShading: m.flatShading,
      transparent: m.transparent,
      opacity: m.opacity,
      side: m.side,
      depthWrite: m.depthWrite,
      wireframe: m.wireframe, // the hanging chair's wire egg stays a wire egg
      alphaTest: m.alphaTest,
      polygonOffset: m.polygonOffset,
      polygonOffsetFactor: m.polygonOffsetFactor,
      polygonOffsetUnits: m.polygonOffsetUnits,
    });
    s.lam.userData = { ...m.userData }; // e.g. its role in the blueprint style (glass)
    // the wall cutaway fades every material of its wall: the twin fades with it
    for (const w of this.walls) {
      const e = w.mats.find((x) => x.m === m);
      if (e) w.mats.push({ m: s.lam, base: e.base });
    }
    return s.lam;
  }

  private setLambert(saver: boolean) {
    const on = saver || this.bright;
    if (on === this.lambert && saver === this.saverLambert) return;
    this.lambert = on;
    this.saverLambert = saver;
    for (const s of this.surfaces) {
      if (on) this.twin(s);
      s.mesh.material = this.lambertOf(s) ? s.lam! : s.std;
    }
    for (const w of this.walls) this.applyFade(w);
  }

  /** Modo ahorro asked for the twins (the bright room uses them too, without it) */
  private saverLambert = false;

  /** Whether a surface shows its Lambert twin now: a bright room keeps its glass glossy, so panes still catch the light. */
  private lambertOf(s: (typeof this.surfaces)[number]): boolean {
    return this.lambert && (this.saverLambert || !this.glassMats.includes(s.std));
  }

  private buildRoom() {
    // floor
    const floor = new Mesh(
      new BoxGeometry(this.L + 2 * T, 0.06, this.D + 2 * T),
      // smoother finish: point lights leave cheap specular highlights on the parquet
      new MeshStandardMaterial({
        map: this.floorTex,
        roughness: this.bright ? 1 : 0.5,
      }),
    );
    // tiles keep their real size (the parquet keeps its old fixed repeat)
    const tile = this.room.floor?.style === "tiles" ? (this.room.floor.tile ?? TILE_DEFAULTS.tile) * TILES_PER_TEXTURE : 0;
    if (tile) (floor.material as MeshStandardMaterial).map!.repeat.set((this.L + 2 * T) / tile, (this.D + 2 * T) / tile);
    else (floor.material as MeshStandardMaterial).map!.repeat.set(3, 1.6);
    if (tile) (floor.material as MeshStandardMaterial).roughness = 0.35;
    floor.position.set(0, -0.03, 0);
    this.scene.add(this.surface(floor));
    const base = new Mesh(new BoxGeometry(this.L + 2 * T + 0.4, 0.08, this.D + 2 * T + 0.4), new MeshStandardMaterial({ color: 0x1d1f26, roughness: 1 }));
    base.position.y = -0.1;
    this.scene.add(this.surface(base));

    // furniture: one merged mesh per finish
    // keyed by finish and own colour ("wood" or "wood#1f9e9a")
    const byFinish = new Map<string, { finish: Finish; color?: string; geos: BufferGeometry[] }>();
    // the printer's bed, toolhead and X beam move during the printer show: built as their own meshes
    const moving = (name: string, i: number) => name === "cama impresora" || name === "cabezal impresora" || (name === "pórtico impresora" && i === 3);
    for (const f of this.room.furniture) {
      if (f.parts) continue; // drawn from its parts (buildPieces)
      const key = f.finish + (f.color ?? "");
      const group = byFinish.get(key) ?? { finish: f.finish, color: f.color, geos: [] };
      f.boxes.forEach((b, i) => !moving(f.name, i) && group.geos.push(boxGeo(b, this.w)));
      byFinish.set(key, group);
    }
    const part = (name: string, i: number) => {
      const f = this.room.furniture.find((x) => x.name === name);
      if (!f?.boxes[i]) return undefined;
      const m = new Mesh(boxGeo(f.boxes[i], this.w), new MeshStandardMaterial({ color: f.color ?? FINISH[f.finish], roughness: 0.6, flatShading: true }));
      this.scene.add(this.surface(m));
      return m;
    };
    if (this.room.printer) {
      const [bed, head, beam] = [part("cama impresora", 0), part("cabezal impresora", 0), part("pórtico impresora", 3)];
      if (bed && head && beam) this.printerParts = { bed, head, beam };
    }
    for (const { finish, color, geos } of byFinish.values()) {
      if (!geos.length) continue; // e.g. the bed plate, now its own mesh
      const merged = mergeGeometries(geos);
      // per-face tint (tops lighter, sides darker) so fused boxes read as separate pieces
      const nrm = merged.getAttribute("normal");
      const col = new Float32Array(nrm.count * 3).map((_, i) => faceShade(nrm.getY(Math.floor(i / 3))));
      merged.setAttribute("color", new BufferAttribute(col, 3));
      const mat = new MeshStandardMaterial({
        vertexColors: true,
        color: color ?? FINISH[finish],
        roughness: finish === "tv" ? 0.3 : 0.85,
        metalness: finish === "tv" ? 0.2 : 0,
        flatShading: true,
        transparent: finish === "water",
        opacity: finish === "water" ? 0.7 : 1,
      });
      const mesh = new Mesh(merged, mat);
      this.scene.add(this.surface(mesh));
      if (finish !== "rug") this.furnitureMeshes.push(mesh);
      geos.forEach((g) => g.dispose());
    }

    this.buildPieces();

    // fake contact shadows: one merged mesh of soft dark quads under the furniture
    const quads = contactShadows(this.room.furniture).map((q) => {
      const g = new PlaneGeometry(q.x1 - q.x0, q.y1 - q.y0);
      g.rotateX(-Math.PI / 2);
      const c = this.w((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, 0.004);
      g.translate(c.x, c.y, c.z);
      return g;
    });
    if (quads.length) {
      const ao = new Mesh(
        mergeGeometries(quads),
        new MeshBasicMaterial({
          color: 0x000000,
          alphaMap: this.aoTex,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
        }),
      );
      quads.forEach((g) => g.dispose());
      ao.renderOrder = 0;
      ao.userData.blueprint = "hide"; // a drawing has no shadows
      this.scene.add(ao);
    }

    // photos on the front of each canvas (they stay black if HA can't serve them)
    const canvases = this.room.furniture.find((f) => f.name === "cuadros")?.boxes ?? [];
    const loader = new TextureLoader();
    canvases.forEach(([x0, x1, , y1, z0, z1], i) => {
      const url = this.room.photos?.[i];
      if (!url) return;
      const mat = new MeshStandardMaterial({ roughness: 0.6, transparent: true, opacity: 0 });
      loader.load(url, (tex) => {
        tex.colorSpace = SRGBColorSpace;
        mat.map = tex;
        mat.opacity = 1;
        mat.transparent = false;
        mat.needsUpdate = true;
        this.requestRender();
      });
      const photo = new Mesh(new PlaneGeometry(x1 - x0 - 0.01, z1 - z0 - 0.01), mat);
      photo.position.copy(this.w((x0 + x1) / 2, y1 + 0.002, (z0 + z1) / 2));
      this.scene.add(photo);
    });

    // board games on the bookcase: one InstancedMesh with per-instance colors
    const games = gameBoxes(this.room.shelf ?? [], 11);
    const gm = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.8, flatShading: true }), games.length);
    const mx = new Matrix4();
    const gc = new Color();
    games.forEach((g, i) => {
      const [x0, x1, y0, y1, z0, z1] = g.box;
      const c = this.w((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      mx.makeScale(x1 - x0, z1 - z0, y1 - y0).setPosition(c);
      gm.setMatrixAt(i, mx);
      gm.setColorAt(i, gc.setHex(g.color, SRGBColorSpace));
    });
    this.scene.add(this.surface(gm));
    // their labels (a band and a stripe on each spine): a second InstancedMesh
    const labels = gameLabels(games);
    if (labels.length) {
      const lm = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.7, flatShading: true }), labels.length);
      labels.forEach((l, i) => {
        const [x0, x1, y0, y1, z0, z1] = l.box;
        mx.makeScale(x1 - x0, z1 - z0, y1 - y0).setPosition(this.w((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
        lm.setMatrixAt(i, mx);
        lm.setColorAt(i, gc.setHex(l.color, SRGBColorSpace));
      });
      this.scene.add(this.surface(lm));
    }

    // walls with openings (north/south run along x, east/west along y)
    this.addWall("north", this.room.walls.north, (u, v) => this.w(u, -T / 2, v), "x", new Vector3(0, 0, -1), -this.D / 2);
    this.addWall("south", this.room.walls.south, (u, v) => this.w(u, this.D + T / 2, v), "x", new Vector3(0, 0, 1), this.D / 2);
    this.addWall("east", this.room.walls.east, (u, v) => this.w(this.L + T / 2, u, v), "y", new Vector3(1, 0, 0), this.L / 2);
    this.addWall("west", this.room.walls.west, (u, v) => this.w(-T / 2, u, v), "y", new Vector3(-1, 0, 0), -this.L / 2);
    // pieces hung on a wall fade and hide with it
    for (const { wall, meshes } of this.wallPieces) {
      const rig = this.walls.find((r) => r.name === wall);
      if (!rig) continue;
      rig.meshes = [...(rig.meshes ?? []), ...meshes];
      for (const m of meshes) {
        const mat = m.material as MeshStandardMaterial;
        rig.mats.push({ m: mat, base: mat.opacity });
      }
    }

    // ceiling: seen from inside only; fades away completely when the camera is above it (cutaway)
    const ceilMat = new MeshStandardMaterial({ color: 0xe9e4dc, roughness: 0.95 });
    const ceiling = new Mesh(new PlaneGeometry(this.L, this.D), ceilMat);
    ceiling.rotation.x = Math.PI / 2; // facing down
    ceiling.position.set(0, this.H, 0);
    this.scene.add(this.surface(ceiling));
    this.walls.push({ name: "ceiling", normal: new Vector3(0, 1, 0), plane: this.H, axis: "y", mats: [{ m: ceilMat, base: 1 }], fade: 1, outsideFade: 0, meshes: [ceiling] });

    // low stubs that stay solid when a wall fades, like the isometric map
    const stubMat = new MeshStandardMaterial({
      color: this.room.wallColor ?? 0xc9c2b8,
      roughness: 0.95,
    });
    const cut = this.room.cutHeight ?? 0.16;
    const { solid, doors } = wallStubs(this.room.walls, this.L, this.D, T, cut);
    for (const d of doors) {
      const door = new Mesh(boxGeo(d.box, this.w), new MeshStandardMaterial({ color: this.room.doorColor ?? 0x9c7a55, roughness: 0.8, flatShading: true }));
      this.scene.add(this.surface(door));
      const parts = this.openingParts.get(`${d.wall}:${d.index}`);
      if (parts) parts.stub = door; // a door a sensor draws hides it (its leaf keeps a solid foot of its own)
    }
    const stubs = solid.map((x) => boxGeo(x, this.w));
    this.scene.add(this.surface(new Mesh(mergeGeometries(stubs), stubMat)));
    stubs.forEach((g) => g.dispose());
  }

  /**
   * Pieces made of parts (elements): the solid parts of all of them merged into a few meshes (per transparency,
   * wireframe and flat/smooth), each part's colour baked in its vertices; pictures and clocks on their own. A piece
   * hung on a wall gets meshes of its own, which fade with that wall.
   */
  private buildPieces() {
    const loader = new TextureLoader();
    type Group = {
      geos: BufferGeometry[];
      opacity: number;
      wireframe: boolean;
      smooth: boolean;
    };
    type Piece = { finish: Finish; parts: ResolvedPart[]; turn?: { deg: number; at: [number, number] } };
    // a turned piece: its parts turn about the centre of its footprint (room x→y clockwise from above is world x→z,
    // a turn of -deg about world y)
    const turnOf = (piece: Piece): Matrix4 | undefined => {
      if (!piece.turn) return undefined;
      const [cx, , cz] = this.w(piece.turn.at[0], piece.turn.at[1], 0);
      return new Matrix4().makeTranslation(cx, 0, cz).multiply(new Matrix4().makeRotationY((-piece.turn.deg * Math.PI) / 180)).multiply(new Matrix4().makeTranslation(-cx, 0, -cz));
    };
    const build = (pieces: Piece[], onMesh: (m: Mesh, pickable: boolean) => void) => {
      const groups = new Map<string, Group>();
      for (const piece of pieces) {
        const turn = turnOf(piece);
        for (const p of piece.parts) {
          if (p.kind === "image" || p.kind === "clock") {
            const mat = new MeshStandardMaterial({
              roughness: 0.7,
              side: DoubleSide,
            });
            if (p.kind === "clock") {
              const tex = clockTexture();
              this.clocks.push(tex);
              mat.map = tex;
              const cg = clockGeometry(p, this.w);
              if (turn) cg.applyMatrix4(turn);
              onMesh(new Mesh(cg, mat), true);
            } else {
              mat.color.set(p.color ?? "#ffffff");
              loader.load(p.src!, (tex) => {
                tex.colorSpace = SRGBColorSpace;
                mat.map = tex;
                mat.color.set(0xffffff);
                mat.needsUpdate = true;
                this.requestRender();
              });
              const ig = imageGeometry(p, this.w);
              if (turn) ig.applyMatrix4(turn);
              onMesh(new Mesh(ig, mat), true);
            }
            continue;
          }
          const g = partGeometry(p, this.w);
          if (!g) continue;
          if (turn) g.applyMatrix4(turn);
          const smooth = p.kind !== "box";
          paint(g, new Color(p.color ?? FINISH[piece.finish]), smooth ? undefined : faceShade);
          const key = `${p.opacity ?? 1}|${!!p.wireframe}|${smooth}`;
          const grp = groups.get(key) ?? {
            geos: [],
            opacity: p.opacity ?? 1,
            wireframe: !!p.wireframe,
            smooth,
          };
          grp.geos.push(g);
          groups.set(key, grp);
        }
      }
      for (const grp of groups.values()) {
        const merged = mergeGeometries(grp.geos);
        grp.geos.forEach((g) => g.dispose());
        const mat = new MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.85,
          flatShading: !grp.smooth,
          wireframe: grp.wireframe,
          transparent: grp.opacity < 1,
          opacity: grp.opacity,
          depthWrite: grp.opacity >= 1,
          side: grp.smooth ? DoubleSide : FrontSide,
        });
        onMesh(new Mesh(merged, mat), grp.opacity >= 1 && !grp.wireframe);
      }
    };
    const loose = this.room.furniture.filter((f) => f.parts && !f.wall) as Piece[];
    build(loose, (m, pickable) => {
      this.scene.add(this.surface(m));
      if (pickable) this.furnitureMeshes.push(m);
    });
    for (const f of this.room.furniture.filter((x) => x.parts && x.wall)) {
      const meshes: Mesh[] = [];
      build([f as Piece], (m) => {
        this.scene.add(m);
        meshes.push(m);
      });
      this.wallPieces.push({ wall: f.wall!, meshes });
    }
    if (this.clocks.length) {
      this.clockTimer = setInterval(() => {
        const now = new Date();
        for (const t of this.clocks) {
          drawClock(t.image as HTMLCanvasElement, now);
          t.needsUpdate = true;
        }
        this.requestRender();
      }, 30_000);
    }
  }

  private addWall(
    name: WallName,
    openings: Opening[],
    at: (u: number, v: number) => Vector3,
    run: "x" | "y",
    normal: Vector3,
    plane: number,
  ) {
    const wallMat = new MeshStandardMaterial({
      color: this.room.wallColor ?? 0xe4ddd2,
      roughness: 0.95,
      side: DoubleSide,
    });
    const rig: WallRig = {
      name,
      normal,
      plane,
      axis: run === "x" ? "z" : "x",
      mats: [{ m: wallMat, base: 1 }],
      fade: 1,
    };
    const geos = wallBoxes(name, openings, this.L, this.D, this.H, T).map((x) => boxGeo(x, this.w));
    const sorted = [...openings].sort((a, b) => a.u0 - b.u0);
    const wall = new Mesh(mergeGeometries(geos), wallMat);
    geos.forEach((g) => g.dispose());
    this.scene.add(this.surface(wall));

    // fills: doors, glass, dark passage
    for (const o of sorted) {
      const w = o.u1 - o.u0;
      const h = o.v1 - o.v0;
      const c = at((o.u0 + o.u1) / 2, (o.v0 + o.v1) / 2);
      let mat: MeshStandardMaterial;
      let depth = 0.04;
      if (o.fill === "door")
        mat = new MeshStandardMaterial({
          color: this.room.doorColor ?? 0x9c7a55,
          roughness: 0.8,
          flatShading: true,
        });
      else if (o.fill === "passage") {
        mat = new MeshStandardMaterial({ color: 0x0d0f14, roughness: 1 });
        depth = 0.01;
      } else {
        mat = new MeshStandardMaterial({
          color: 0x24344c,
          emissive: 0x0e1a2c,
          roughness: 0.15,
          metalness: 0.1,
          transparent: true,
          opacity: this.bright ? 0.75 : 0.55,
        });
        mat.userData.blueprint = "glass";
        this.glassMats.push(mat);
      }
      const g = run === "x" ? new BoxGeometry(w, h, depth) : new BoxGeometry(depth, h, w);
      const m = new Mesh(g, mat);
      m.position.copy(c);
      if (o.fill === "passage") m.position.add(normal.clone().multiplyScalar(T / 2));
      this.scene.add(this.surface(m));
      const parts = { fill: m, curtains: [] as Mesh[] };
      this.openingParts.set(`${name}:${openings.indexOf(o)}`, parts);
      rig.mats.push({ m: mat, base: mat.opacity });
      if (o.fill === "window" && run === "y" && this.room.curtains !== false) {
        // curtains on the east window
        const cm = new MeshStandardMaterial({ color: 0xece4d2, roughness: 1, transparent: true, opacity: 0.85, flatShading: true });
        for (const cu of [o.u0 + 0.12, o.u1 - 0.12]) {
          const cg = new BoxGeometry(0.06, h + 0.2, 0.3);
          const cmesh = new Mesh(cg, cm);
          cmesh.position.copy(at(cu, o.v0 + h / 2));
          cmesh.position.x -= 0.1;
          this.scene.add(this.surface(cmesh));
          parts.curtains.push(cmesh);
        }
        rig.mats.push({ m: cm, base: cm.opacity });
      }
    }
    this.walls.push(rig);
  }

  // ---------- light rigs ----------

  /** A thin pole or rod: thicker in the pixel style (see setPixelStyle). */
  private thin(m: Mesh): Mesh {
    m.userData.thin = true;
    if (this.pixel) m.scale.set(PIXEL_THIN, 1, PIXEL_THIN);
    return m;
  }

  private buildRig(cfg: LightConfig): LightRig {
    const [x, y, z] = cfg.position;
    const group = new Group();
    const pos = this.w(x, y, z);
    const shadeMat = () => {
      const m = new MeshStandardMaterial({ color: 0xf2ecdf, roughness: 0.6, flatShading: true, emissive: 0x000000 });
      m.userData.blueprint = "light"; // blueprint: blue while off, warm while lit
      return m;
    };
    const metal = new MeshStandardMaterial({ color: FINISH.metal, roughness: 0.5, metalness: 0.4, flatShading: true });
    const shades: MeshStandardMaterial[] = [];
    const pools: Mesh[] = [];
    const add = (o: Object3D) => {
      group.add(o);
      return o;
    };
    // direction into the room for wall-mounted fixtures
    const inward =
      y <= 0.05 ? new Vector3(0, 0, 1) : y >= this.D - 0.05 ? new Vector3(0, 0, -1) : x <= 0.05 ? new Vector3(1, 0, 0) : x >= this.L - 0.05 ? new Vector3(-1, 0, 0) : new Vector3(0, 0, 1);
    let lightPos = pos.clone();
    let body: Mesh | undefined;
    let anchor = pos.clone();
    const floorPool = (cx: number, cz: number, size: number) => pools.push(this.pool(new Vector3(cx, 0.015, cz), size, "floor"));

    if (cfg.fixtureParts?.length) {
      // an own fixture (an element): its glow parts are the shade, the rest keeps its colours
      const glow: BufferGeometry[] = [];
      const solid: BufferGeometry[] = [];
      for (const p of cfg.fixtureParts) {
        const g = partGeometry(p, this.w);
        if (!g) continue;
        paint(g, new Color(p.glow ? 0xffffff : (p.color ?? FINISH.metal)));
        (p.glow ? glow : solid).push(g);
      }
      if (glow.length) {
        const m = shadeMat();
        m.side = DoubleSide;
        m.flatShading = false;
        shades.push(m);
        const mesh = new Mesh(mergeGeometries(glow), m);
        body = mesh;
        add(mesh);
      }
      if (solid.length)
        add(
          new Mesh(
            mergeGeometries(solid),
            new MeshStandardMaterial({
              vertexColors: true,
              roughness: 0.6,
              metalness: 0.2,
            }),
          ),
        );
      [...glow, ...solid].forEach((g) => g.dispose());
      lightPos = this.w(x, y, z - 0.1);
      anchor = this.w(x, y, z + 0.25);
      floorPool(pos.x, pos.z, KIND[cfg.kind].pool);
    } else switch (cfg.kind) {
      case "sconce": {
        const plate = new Mesh(new BoxGeometry(0.16, 0.22, 0.03), metal);
        const shadeM = shadeMat();
        shades.push(shadeM);
        // frosted quarter-sphere: the front half of a bowl, open upwards (the light goes mostly up)
        const shade = new Mesh(new SphereGeometry(0.12, 14, 6, 0, Math.PI, Math.PI / 2, Math.PI / 2), shadeM);
        shadeM.side = DoubleSide;
        const yaw = Math.atan2(inward.x, inward.z);
        plate.position.copy(pos).addScaledVector(inward, 0.015);
        plate.rotation.y = yaw;
        shade.position.copy(pos).addScaledVector(inward, 0.03);
        shade.rotation.y = yaw;
        add(plate);
        add(shade);
        lightPos = pos.clone().addScaledVector(inward, 0.18).setY(pos.y + 0.22); // above the bowl: the wall lights up, not down
        // the wall wash is the upward fan decal of the wall light (lightDecals)
        floorPool(pos.x + inward.x * 0.6, pos.z + inward.z * 0.6, KIND.sconce.pool);
        anchor = pos.clone().addScaledVector(inward, 0.1);
        break;
      }
      case "ceiling": {
        const rod = this.thin(new Mesh(new CylinderGeometry(0.012, 0.012, this.H - 2.28, 6), metal));
        rod.position.copy(this.w(x, y, (this.H + 2.28) / 2));
        const plate = new Mesh(new CylinderGeometry(0.1, 0.1, 0.03, 12), metal);
        plate.position.copy(this.w(x, y, this.H - 0.015));
        const bar = new Mesh(new BoxGeometry(0.03, 0.03, 0.82), metal);
        bar.position.copy(this.w(x, y, 2.28));
        add(rod);
        add(plate);
        add(bar);
        for (const dy of [-0.38, 0, 0.38]) {
          const m = shadeMat();
          shades.push(m);
          const spot = new Mesh(new CylinderGeometry(0.055, 0.055, 0.17, 10), m);
          spot.position.copy(this.w(x, y + dy, 2.18));
          add(spot);
        }
        lightPos = this.w(x, y, 1.95);
        floorPool(pos.x, pos.z, KIND.ceiling.pool);
        anchor = this.w(x, y, 2.3);
        break;
      }
      case "strip": {
        const m = shadeMat();
        shades.push(m);
        const strip = new Mesh(new BoxGeometry(1.06, 0.025, 0.03), m);
        strip.position.copy(this.w(x, y - 0.02, z));
        add(strip);
        const wash = this.pool(this.w(x, 0.012, z + 0.25), 1, "wall", new Vector3(0, 0, 1));
        wash.scale.set(1.8, 0.9, 1);
        pools.push(wash);
        lightPos = this.w(x, y + 0.15, z + 0.1);
        anchor = this.w(x, y, z + 0.08);
        break;
      }
      case "bar": {
        const m = shadeMat();
        shades.push(m);
        const barMesh = new Mesh(new BoxGeometry(0.05, 1.18, 0.05), m);
        body = barMesh;
        barMesh.position.copy(this.w(x, y, 0.62));
        const foot = new Mesh(new BoxGeometry(0.2, 0.03, 0.2), metal);
        foot.position.copy(this.w(x, y, 0.015));
        add(barMesh);
        add(foot);
        const wash = this.pool(this.w(x, 0.012, 0.8), 1, "wall", new Vector3(0, 0, 1));
        wash.scale.set(1.1, 1.8, 1);
        pools.push(wash);
        floorPool(pos.x, pos.z + 0.2, KIND.bar.pool);
        lightPos = this.w(x, y + 0.2, 0.8);
        anchor = this.w(x, y, 1.25);
        break;
      }
      case "cube": {
        const m = shadeMat();
        shades.push(m);
        const cube = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), m);
        cube.position.copy(this.w(x, y, Math.max(0.65, z)));
        add(cube);
        floorPool(pos.x + 0.2, pos.z + 0.2, KIND.cube.pool);
        lightPos = this.w(x + 0.15, y + 0.15, z + 0.1);
        anchor = this.w(x, y, z + 0.18);
        break;
      }
      case "ufo":
      case "pedestal": {
        const pole = this.thin(new Mesh(new CylinderGeometry(0.014, 0.014, z - 0.05, 6), metal));
        pole.position.copy(this.w(x, y, (z - 0.05) / 2));
        const foot = new Mesh(new CylinderGeometry(0.13, 0.15, 0.03, 12), metal);
        foot.position.copy(this.w(x, y, 0.015));
        add(pole);
        add(foot);
        const m = shadeMat();
        shades.push(m);
        const shade =
          cfg.kind === "ufo"
            ? new Mesh(new CylinderGeometry(0.26, 0.2, 0.07, 14), m)
            : new Mesh(new CylinderGeometry(0.15, 0.15, 0.3, 16, 1, true), m); // fabric drum, open: the inside glows
        if (cfg.kind === "pedestal") m.side = DoubleSide;
        shade.position.copy(pos);
        add(shade);
        floorPool(pos.x, pos.z, KIND[cfg.kind].pool);
        lightPos = this.w(x, y, z - 0.1);
        anchor = this.w(x, y, z + 0.2);
        break;
      }
      case "pendant": {
        // a shade hanging on its cord from the ceiling: z is the shade's centre
        const top = Math.min(z + 0.12, this.H);
        const cord = this.thin(new Mesh(new CylinderGeometry(0.006, 0.006, Math.max(this.H - top, 0.01), 5), metal));
        cord.position.copy(this.w(x, y, (this.H + top) / 2));
        const rose = new Mesh(new CylinderGeometry(0.06, 0.06, 0.025, 12), metal);
        rose.position.copy(this.w(x, y, this.H - 0.0125));
        const cap = new Mesh(new CylinderGeometry(0.035, 0.05, 0.05, 12), metal);
        cap.position.copy(this.w(x, y, z + 0.1));
        add(cord);
        add(rose);
        add(cap);
        const m = shadeMat();
        m.side = DoubleSide; // open below: the inside glows
        shades.push(m);
        const shade = new Mesh(new CylinderGeometry(0.06, 0.17, 0.2, 16, 1, true), m);
        shade.position.copy(pos);
        add(shade);
        floorPool(pos.x, pos.z, KIND.pendant.pool);
        lightPos = this.w(x, y, z - 0.12);
        anchor = this.w(x, y, z + 0.25);
        break;
      }
      case "beam": {
        const m = shadeMat();
        shades.push(m);
        const beam = new Mesh(new BoxGeometry(0.34, 0.012, 0.025), m);
        beam.position.copy(this.w(x, y, z));
        add(beam);
        body = beam;
        floorPool(pos.x, pos.z + 0.05, KIND.beam.pool);
        lightPos = this.w(x, y - 0.1, z - 0.08);
        anchor = this.w(x, y, z + 0.32);
        break;
      }
      default: {
        const m = shadeMat();
        shades.push(m);
        const b = new Mesh(new SphereGeometry(0.08, 10, 8), m);
        b.position.copy(pos);
        add(b);
        floorPool(pos.x, pos.z, KIND.bulb.pool);
      }
    }

    // limited range: a lamp lights its corner, the wall decals do the far-wall work
    const point = new PointLight(0xffffff, 0, 4.5, 2);
    point.position.copy(lightPos);
    add(point);

    const glow = new Sprite(new SpriteMaterial({ map: this.glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    // sconce halo sits a little above the bowl: its light goes up
    glow.position.copy(cfg.kind === "ceiling" ? this.w(x, y, 2.1) : cfg.kind === "sconce" ? pos.clone().addScaledVector(inward, 0.08).setY(pos.y + 0.12) : pos);
    glow.scale.setScalar(KIND[cfg.kind].glow);
    glow.visible = false;
    glow.renderOrder = 2;
    add(glow);
    const core = new Sprite(new SpriteMaterial({ map: this.glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }));
    core.position.copy(glow.position);
    core.scale.setScalar(0.25);
    core.visible = false;
    core.renderOrder = 3;
    add(core);
    pools.forEach((p) => add(p));

    // generous invisible hit target so small fixtures are easy to tap on a phone
    const hit = new Mesh(new SphereGeometry(cfg.kind === "ceiling" ? 0.5 : 0.38, 8, 6), new MeshBasicMaterial({ visible: false }));
    hit.position.copy(cfg.kind === "bar" ? this.w(x, y, 0.7) : anchor.clone().lerp(pos, 0.5));
    hit.userData.entity = cfg.entity;
    add(hit);

    const parts = group.children.filter((o): o is Mesh => o instanceof Mesh && o !== hit && !pools.includes(o));
    const shadeMeshes = parts.filter((m) => shades.includes(m.material as MeshStandardMaterial));
    return { cfg, group, point, shades, shadeBase: new Color(0xf2ecdf), glow, core, pools, hit, anchor, body, parts, shadeMeshes, ledCount: 0, lit: false, available: true, max: cfg.max_intensity ?? KIND[cfg.kind].power, perceived: 0, color: new Color(0), surface: new Color(0) };
  }

  /** Additive radial "light pool" decal on the floor or on a wall. */
  private pool(at: Vector3, size: number, where: "floor" | "wall", facing?: Vector3): Mesh {
    const m = new Mesh(
      new PlaneGeometry(size, size),
      new MeshBasicMaterial({ map: this.glowTex, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }),
    );
    m.position.copy(at);
    if (where === "floor") m.rotation.x = -Math.PI / 2;
    else if (facing) m.lookAt(at.clone().add(facing));
    m.visible = false;
    m.renderOrder = 1;
    return m;
  }
}

/** Segment count drawn for an addressable strip (downsampled above 150 LEDs). */
export const segmentsFor = (leds: number) => (leds > 150 ? Math.ceil(leds / Math.ceil(leds / 150)) : leds);

function disposeTree(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as { material?: Material | Material[] }).material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose(); // shared textures are disposed by their owner
  });
}

