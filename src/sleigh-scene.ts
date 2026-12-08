/**
 * `xmas.moment`: the sleigh flies over the house in SLEIGH_MS along a three-act path framed from the camera of the
 * moment (sleigh-path.ts): a far spark, a close pass over the roof, a fast climb out. It casts a gold glow and a soft
 * shadow on the floor, draws a ribbon of light behind it and drops star dust that fades before reaching the floor.
 *
 * The model (ha-plano-3d-sleigh.glb, from assets-src/sleigh.py) and the glTF loader are fetched only when the moment
 * launches, or ahead in the countdown's last hour; until they arrive, or if they fail, a low-poly box sleigh flies
 * (original geometry: a curled body, two runners, a sack of presents). With reduced motion or Modo ahorro nothing
 * moves: the sleigh hovers in the middle of the view, with a still scatter of sparkles, for the same time.
 *
 * Its finale (sleigh-fx.ts): at FINALE_K a rain of sparkles falls on the tree (or the middle of the room) and its
 * star flashes (the card opens the 25th's presents at that same instant); the gift-bringer waves at the close pass
 * (the model's «wave» clip); the lantern and the collar bells glow (the model's glow_* nodes, one Points draw); at
 * the end the sleigh shrinks into a point of light that bursts into a four-point star.
 */
import {
  AdditiveBlending,
  AnimationMixer,
  Box3,
  CanvasTexture,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  LoopOnce,
  MeshLambertMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Bone,
  type Object3D,
  type SkinnedMesh,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { dustCount, groundGlow, makeFlight, ribbonStrip, sleighScale, type Flight, type FlightRoom, type FlightView, type V3 } from "./sleigh-path";
import { canSwap, keepTrack, ModelCache, sleighModelUrl } from "./sleigh-model";
import { crossed, exitFx, finaleFlash, finaleSpot, glowLevel, rainOn, WAVE_K } from "./sleigh-fx";
import { GIFT_COLORS, giftBoxes, RIBBON_COLORS, SLEIGH_MS } from "./xmas";
import { giftAt, handOffset, openSides, planThrow, RELEASE_K, THROW_K, throwArmTime, THROWN_GIFT, type GiftThrow } from "./gift-throw";
import { VERSION } from "./version";

interface SleighModel {
  scene: Group;
  clips: AnimationClip[];
}

/** One load per page, shared by every card (they all start together). */
const MODEL = new ModelCache<SleighModel>(async () => {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const gltf = await new GLTFLoader().loadAsync(sleighModelUrl(import.meta.url, VERSION));
  // a glow of its own colour, so it reads against the night room (the materials are shared by every clone); the
  // colours are per vertex, so the emissive is multiplied by them in the shader
  gltf.scene.traverse((o) => {
    o.frustumCulled = false; // skinned: its bounds are the rest pose's
    const m = (o as Mesh).material as MeshStandardMaterial | undefined;
    if (!m?.isMeshStandardMaterial) return;
    if (!m.vertexColors) {
      m.emissive.copy(m.color).multiplyScalar(0.35);
      return;
    }
    m.emissive.setScalar(0.35);
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n\ttotalEmissiveRadiance *= vColor.rgb;\n#endif",
      );
    };
  });
  // every bone is written into every clip: «wave» keeps the arm alone, «trot» leaves it alone
  for (const c of gltf.animations) c.tracks = c.tracks.filter((t) => keepTrack(c.name, t.name));
  return { scene: gltf.scene, clips: gltf.animations };
});

/** Fetch the model ahead (the countdown's last hour). */
export function preloadSleighModel(): Promise<SleighModel | null> {
  return MODEL.request();
}

const DUST_LIFE = 2.6; // s at most
const STILL_SPARKLES = 56;
const RIBBON = 40;
/** The model's length, sleigh and reindeer (m): the box sleigh is sized against it. */
const TEAM_LENGTH = 3.4;
const SPARKLE = [new Color(0xffd36b), new Color(0xfff4d6), new Color(0xffb347)];
const GLOW = new Color(0xffc45a).multiplyScalar(1.6);
/** The model's glowing nodes: the lantern first, then the bells. */
const GLOW_NODES = ["glow_lantern", "glow_bell_1", "glow_bell_2", "glow_bell_3", "glow_bell_4"];
const LANTERN = new Color(0xffc867).multiplyScalar(1.5);
const BELL = new Color(0xffe2a0).multiplyScalar(1.3);
const RAIN = [new Color(0xffe9a8), new Color(0xffffff), new Color(0xffd36b)];

/** A four-point star (the farewell's burst and the tree star's flash): two thin crossed spikes and a bright core. */
function starTexture(): Texture | undefined {
  if (typeof document === "undefined") return undefined;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (!g) return undefined;
  g.globalCompositeOperation = "lighter";
  const fade = (r: number) => {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, r);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.25, "rgba(255,236,180,0.85)");
    grd.addColorStop(1, "rgba(255,200,90,0)");
    return grd;
  };
  for (const [w, h] of [
    [5, 63],
    [63, 5],
  ]) {
    g.fillStyle = fade(63);
    g.beginPath();
    g.moveTo(64 - w, 64);
    g.lineTo(64, 64 - h);
    g.lineTo(64 + w, 64);
    g.lineTo(64, 64 + h);
    g.closePath();
    g.fill();
  }
  g.fillStyle = fade(22);
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Boxes [w, h, d, x, y, z] in the sleigh's own frame (x forward, y up, z across), one merged mesh per material. */
const BODY: number[][] = [
  [0.9, 0.3, 0.5, 0, 0.32, 0], // tub
  [0.18, 0.42, 0.5, -0.4, 0.5, 0], // high back
  [0.16, 0.2, 0.46, 0.5, 0.42, 0], // curled front
  [0.1, 0.14, 0.42, 0.6, 0.56, 0],
];
const TRIM: number[][] = [
  [0.92, 0.04, 0.52, 0, 0.48, 0],
  [0.2, 0.04, 0.52, -0.4, 0.72, 0],
];
const RUNNERS: number[][] = [
  [1.15, 0.035, 0.04, 0.05, 0.04, 0.2],
  [1.15, 0.035, 0.04, 0.05, 0.04, -0.2],
  [0.05, 0.16, 0.04, 0.64, 0.12, 0.2], // curls
  [0.05, 0.16, 0.04, 0.64, 0.12, -0.2],
  [0.04, 0.16, 0.04, -0.25, 0.12, 0.2], // struts
  [0.04, 0.16, 0.04, -0.25, 0.12, -0.2],
  [0.04, 0.16, 0.04, 0.3, 0.12, 0.2],
  [0.04, 0.16, 0.04, 0.3, 0.12, -0.2],
];
const GIFTS: [number[], number][] = [
  [[0.16, 0.14, 0.16, 0.15, 0.55, 0.1], 0x2fa84f],
  [[0.13, 0.18, 0.13, 0.25, 0.57, -0.12], 0x3d8bff],
];

function boxes(list: number[][]): BufferGeometry {
  const parts = list.map(([w, h, d, x, y, z]) => new BoxGeometry(w, h, d).translate(x, y, z));
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

/** The fallback: the low-poly box sleigh (its own geometry and materials, disposed with the layer). */
function boxSleigh(): Group {
  const g = new Group();
  const mat = (hex: number, extra: Partial<{ emissive: number; metalness: number; roughness: number }> = {}) => {
    const m = new MeshStandardMaterial({ color: new Color(hex), roughness: extra.roughness ?? 0.55, metalness: extra.metalness ?? 0 });
    if (extra.emissive !== undefined) m.emissive = new Color(extra.emissive).convertSRGBToLinear().multiplyScalar(0.55);
    return m;
  };
  const add = (geo: BufferGeometry, m: MeshStandardMaterial) => g.add(new Mesh(geo, m));
  add(boxes(BODY), mat(0xb3202a, { emissive: 0x6b0f14 }));
  add(boxes(TRIM), mat(0xe2b13c, { metalness: 0.6, roughness: 0.35, emissive: 0x8a6510 }));
  add(boxes(RUNNERS), mat(0xc9a14a, { metalness: 0.7, roughness: 0.3 }));
  add(new IcosahedronGeometry(0.2, 0).scale(1, 0.9, 1).translate(-0.18, 0.6, 0), mat(0x7a4b2a));
  for (const [b, hex] of GIFTS) add(boxes([b]), mat(hex, { emissive: hex }));
  return g;
}

/** Wraps a body so the path point is the middle of its bounding box; returns the wrapper and its length (x). */
/** The model's right mitten: its arm bone and the hand's offset in that bone's space (rest pose). */
function mittenOf(holder: Object3D): { bone: Bone; offset: Vector3 } | undefined {
  const bone = holder.getObjectByName("arm_r") as Bone | undefined;
  if (!bone) return undefined;
  let offset: Vector3 | undefined;
  holder.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!offset && m.isSkinnedMesh && m.skeleton.bones.includes(bone)) offset = handOffset(m, bone);
  });
  return offset && { bone, offset };
}

function centred(body: Object3D): { holder: Group; length: number } {
  const box = new Box3().setFromObject(body);
  const c = box.getCenter(new Vector3());
  body.position.sub(c);
  const holder = new Group();
  holder.add(body);
  return { holder, length: Math.max(0.3, box.max.x - box.min.x) };
}

export class SleighLayer {
  private root?: Group;
  private body?: { holder: Group; length: number; model: boolean; mixer?: AnimationMixer; trot?: AnimationAction; wave?: AnimationAction; glows: Object3D[]; mitten?: { bone: Bone; offset: Vector3 } };
  private ribbon?: Mesh;
  private dust?: Points;
  private glow?: Mesh;
  private shade?: Mesh;
  /** the spark around the sleigh: bright while it is far (act 1) and as it leaves */
  private spark?: Sprite;
  /** the farewell's four-point star, around the spark */
  private star?: Sprite;
  /** the tree star's flash at the finale (world, at the finale spot) */
  private flash?: Sprite;
  private starTex?: Texture;
  /** the lantern and bell glows: one point each */
  private lights?: Points;
  /** where the finale happens (the tree's star, or over the middle of the room) */
  private spot: V3 = [0, 1.5, 0];
  /** the flight's fraction at the previous frame (marks crossed: the wave) */
  private prevK = 0;
  private motes: { born: number; life: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; c: Color }[] = [];
  private flight?: Flight;
  private view?: FlightView;
  private start = 0;
  private still = false;
  private last = 0;
  private lastEmit = 0;
  private next = 0;
  private scale = 1;
  /** still: hides the hovering sleigh after SLEIGH_MS (no animation loop spins meanwhile) */
  private stillTimer?: ReturnType<typeof setTimeout>;
  /** the present thrown from the sack after the finale (a closed box, as the pile's) and its landing sparkle */
  private gift?: Group;
  private landFlash?: Sprite;
  /** where this flight's present lands (none: still, or no tree) and its arc, planned at the release's frame (`launchK`) */
  private toss?: { spot: { pos: V3; yaw: number; scale: number }; plan?: GiftThrow; launchK?: number };
  /** the wave clip is posing the throw */
  private throwing = false;
  /** the model's clone, made once and flown again on every launch */
  private modelBody?: { holder: Group; length: number };

  constructor(
    private parent: Object3D,
    private glowTex: Texture,
    private room: FlightRoom,
    private device: { coarse: boolean; minSide: number },
    /** asks the scene for one frame (still: the model arriving late, the end of the hover) */
    private redraw: () => void = () => {},
  ) {}

  get flying(): boolean {
    return !!this.root?.visible;
  }

  /** The 3D model is the one flying (debug, read by the harness). */
  get usingModel(): boolean {
    return !!this.body?.model;
  }

  /**
   * Sends the sleigh (again, from the start), framed from `view`. `still`: no motion, it hovers in the middle.
   * `treeTop`: the Christmas tree's star (world), where the finale rains; omitted: over the middle of the room.
   * `land`: where the thrown present lands beside the tree (DeviceLayer.throwSpot); omitted: nothing is thrown.
   */
  fly(now: number, still: boolean, view: FlightView, treeTop?: V3, land?: { pos: V3; yaw: number; scale: number }) {
    this.build();
    this.start = now;
    this.still = still;
    this.last = 0;
    this.prevK = 0;
    this.spot = finaleSpot(treeTop, this.room.height);
    this.lastEmit = 0;
    this.motes = [];
    this.view = view;
    this.flight = makeFlight(view, this.room);
    if (MODEL.ready) this.useModel(MODEL.ready);
    else {
      if (!this.body) this.setBody(centred(boxSleigh()), false);
      void MODEL.request().then((m) => {
        if (m && this.root?.visible && !this.body?.model && (this.still || canSwap(this.k(performance.now())))) this.useModel(m);
      });
    }
    this.root!.visible = true;
    this.dust!.visible = true;
    this.ribbon!.visible = !still;
    this.glow!.visible = this.shade!.visible = !still;
    this.flash!.visible = this.star!.visible = false;
    this.gift!.visible = this.landFlash!.visible = false;
    this.toss = !still && land ? { spot: land } : undefined;
    this.throwing = false;
    this.place(still ? 0.4 : 0);
    this.paintLights(now, still ? 0.4 : 0);
    clearTimeout(this.stillTimer);
    if (still) {
      this.scatter();
      this.stillTimer = setTimeout(() => {
        this.stop();
        this.redraw();
      }, SLEIGH_MS);
    } else this.clearDust();
  }

  /**
   * The flight's fraction while it really flies (the roof reindeer greets it at the close pass); undefined when
   * still (reduced motion, Modo ahorro) or not flying.
   */
  waveK(now: number): number | undefined {
    return this.root?.visible && !this.still ? this.k(now) : undefined;
  }

  /**
   * Compiles the shaders ahead (with the preload, so the first take-off does not stutter): everything of the
   * flight is shown for one `compile` call and hidden again. Never while flying.
   */
  warm(compile: () => void) {
    if (this.root?.visible) return;
    this.build();
    if (MODEL.ready) this.useModel(MODEL.ready);
    const parts = [this.root, this.dust, this.ribbon, this.glow, this.shade, this.lights, this.flash, this.star, this.gift, this.landFlash];
    for (const o of parts) if (o) o.visible = true;
    try {
      compile();
    } finally {
      for (const o of parts) if (o) o.visible = false;
    }
  }

  stop() {
    clearTimeout(this.stillTimer);
    for (const o of [this.root, this.dust, this.ribbon, this.glow, this.shade, this.lights, this.flash, this.gift, this.landFlash]) if (o) o.visible = false;
  }

  /** ~30 fps while flying. */
  update(now: number): { draw: boolean; keep: boolean } {
    if (!this.root?.visible) return { draw: false, keep: false };
    const k = this.k(now);
    if (k >= 1) {
      this.stop();
      return { draw: true, keep: false };
    }
    if (this.still) return { draw: false, keep: false }; // the hover ends on its timer
    if (now - this.last < 33) return { draw: false, keep: true };
    const dt = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    this.place(k);
    const b = this.body!;
    if (b.wave && crossed(this.prevK, k, WAVE_K)) b.wave.reset().fadeIn(0.25).play();
    this.poseThrow(k);
    this.prevK = k;
    if (b.mixer && b.trot) {
      b.trot.timeScale = Math.min(2.5, Math.max(0.5, this.flight!.pose(k).speed));
      b.mixer.update(dt);
    }
    this.paintRibbon(k);
    this.paintGround(k);
    this.paintLights(now, k);
    this.paintFinale(k);
    if (exitFx(k).body > 0) this.emit(now);
    if (rainOn(k)) this.rain(now, dt);
    this.paintGift(k);
    this.paintDust(now);
    return { draw: true, keep: true };
  }

  dispose() {
    clearTimeout(this.stillTimer);
    this.dropBody();
    this.modelBody = undefined;
    (this.spark?.material as SpriteMaterial | undefined)?.dispose();
    (this.star?.material as SpriteMaterial | undefined)?.dispose();
    this.starTex?.dispose();
    (this.landFlash?.material as SpriteMaterial | undefined)?.dispose();
    this.gift?.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      (m.material as { dispose?: () => void } | undefined)?.dispose?.();
    });
    this.gift?.removeFromParent();
    this.landFlash?.removeFromParent();
    this.gift = this.landFlash = undefined;
    for (const o of [this.root, this.dust, this.ribbon, this.glow, this.shade, this.lights, this.flash]) {
      if (!o) continue;
      o.removeFromParent();
      const m = o as Mesh;
      m.geometry?.dispose();
      (m.material as { dispose?: () => void } | undefined)?.dispose?.();
    }
    this.root = this.dust = this.ribbon = this.glow = this.shade = this.lights = undefined;
    this.flash = this.star = undefined;
  }

  private k(now: number): number {
    return (now - this.start) / SLEIGH_MS;
  }

  private build() {
    if (this.root) return;
    const add = <T extends Object3D>(o: T): T => {
      o.raycast = () => {};
      o.frustumCulled = false;
      o.visible = false;
      this.parent.add(o);
      return o;
    };
    this.root = add(new Group());
    // the ribbon: a strip of RIBBON segments rebuilt every frame from the path
    const rg = new BufferGeometry();
    rg.setAttribute("position", new BufferAttribute(new Float32Array(RIBBON * 6), 3));
    rg.setAttribute("color", new BufferAttribute(new Float32Array(RIBBON * 6), 3));
    const idx: number[] = [];
    for (let i = 0; i < RIBBON - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    rg.setIndex(idx);
    this.ribbon = add(new Mesh(rg, new MeshBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false })));
    // star dust: points with their own size, twinkling through their colour (additive)
    const n = dustCount(this.device);
    const dg = new BufferGeometry();
    dg.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3));
    dg.setAttribute("color", new BufferAttribute(new Float32Array(n * 3), 3));
    const sizes = new Float32Array(n);
    for (let i = 0; i < n; i++) sizes[i] = 0.5 + ((i * 0.618) % 1) * 1.1;
    dg.setAttribute("aSize", new BufferAttribute(sizes, 1));
    const dm = new PointsMaterial({ size: 0.16, map: this.glowTex, vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
    dm.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("uniform float size;", "uniform float size;\nattribute float aSize;").replace("gl_PointSize = size;", "gl_PointSize = size * aSize;");
    };
    this.dust = add(new Points(dg, dm));
    // the floor: a gold glow (additive) and a soft shadow under it, one flat disc each
    const disc = () => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.glow = add(new Mesh(disc(), new MeshBasicMaterial({ map: this.glowTex, color: GLOW, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false })));
    this.shade = add(new Mesh(disc(), new MeshBasicMaterial({ map: this.glowTex, color: 0x000000, transparent: true, depthWrite: false })));
    this.glow.renderOrder = 2;
    this.shade.renderOrder = 1;
    this.spark = new Sprite(new SpriteMaterial({ map: this.glowTex, color: new Color(0xffd98a).multiplyScalar(1.4), blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
    this.spark.raycast = () => {};
    this.root.add(this.spark);
    // the farewell's star and the tree star's flash (a four-point star), additive
    this.starTex = starTexture();
    const starMat = () => new SpriteMaterial({ map: this.starTex ?? this.glowTex, color: new Color(0xfff0c8).multiplyScalar(1.6), blending: AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    this.star = new Sprite(starMat());
    this.star.raycast = () => {};
    this.star.visible = false;
    this.root.add(this.star);
    this.flash = add(new Sprite(starMat()));
    this.flash.renderOrder = 3;
    // the lantern and bells: one point each, with a size of its own and a few pixels at least (far away)
    const lg = new BufferGeometry();
    lg.setAttribute("position", new BufferAttribute(new Float32Array(GLOW_NODES.length * 3), 3));
    lg.setAttribute("color", new BufferAttribute(new Float32Array(GLOW_NODES.length * 3), 3));
    lg.setAttribute("aSize", new BufferAttribute(new Float32Array(GLOW_NODES.map((_, i) => (i === 0 ? 0.6 : 0.24))), 1));
    const lm = new PointsMaterial({ size: 1, map: this.glowTex, vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
    lm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace("uniform float size;", "uniform float size;\nattribute float aSize;")
        .replace("gl_PointSize = size;", "gl_PointSize = size * aSize;")
        .replace("#include <fog_vertex>", "#include <fog_vertex>\n\tgl_PointSize = max(gl_PointSize, 16.0 * aSize);");
    };
    this.lights = add(new Points(lg, lm));
    this.lights.renderOrder = 4;
    // the thrown present: the pile's closed box, centred (it spins about its middle), and its landing sparkle
    this.gift = add(new Group());
    const g = { ...THROWN_GIFT, x: 0, z: 0, y: -THROWN_GIFT.h / 2 };
    for (const bx of giftBoxes(g, false)) {
      const color = bx.kind === "ribbon" ? RIBBON_COLORS[g.ribbon]! : GIFT_COLORS[g.color]!;
      const m = new Mesh(new BoxGeometry(...bx.size).rotateY(bx.rot).translate(...bx.pos), new MeshLambertMaterial({ color, emissive: new Color(color).multiplyScalar(0.12), flatShading: true, transparent: true }));
      m.raycast = () => {};
      this.gift.add(m);
    }
    this.landFlash = add(new Sprite(starMat()));
    this.landFlash.renderOrder = 3;
  }

  /** The throw: the wave clip posed by hand (its rise until the release, its lowering after it). */
  private poseThrow(k: number) {
    const wave = this.body?.wave;
    if (!wave || !this.toss) return;
    const t = throwArmTime(k);
    if (t === undefined) {
      if (this.throwing) wave.stop();
      this.throwing = false;
      return;
    }
    if (!this.throwing) wave.reset().play();
    this.throwing = true;
    wave.paused = true;
    wave.time = t;
  }

  /**
   * The throwing hand now (world): the model's right mitten (its arm bone as posed this frame), else the box sleigh's
   * sack, else the sleigh itself.
   */
  private hand(): Vector3 {
    const m = this.body?.mitten;
    if (m) {
      m.bone.updateWorldMatrix(true, false);
      return m.bone.localToWorld(m.offset.clone());
    }
    const h = this.body?.holder.getObjectByName("sack") ?? this.root!;
    return h.getWorldPosition(new Vector3());
  }

  /**
   * The thrown present: in the mitten while the arm winds up, then planned from the hand of the first frame past the
   * release (wherever the sleigh really is), flying, bouncing, resting with a sparkle, fading out.
   */
  private paintGift(k: number) {
    const toss = this.toss;
    const gift = this.gift!;
    if (!toss || k < THROW_K) {
      gift.visible = this.landFlash!.visible = false;
      return;
    }
    const { spot } = toss;
    gift.scale.setScalar(spot.scale);
    if (k < RELEASE_K) {
      gift.visible = true;
      gift.position.copy(this.hand());
      gift.rotation.set(0, spot.yaw - 1.2, 0);
      for (const c of gift.children) ((c as Mesh).material as MeshLambertMaterial).opacity = 1;
      this.landFlash!.visible = false;
      return;
    }
    if (!toss.plan) {
      const p = this.hand();
      const room = { ...this.room, open: openSides(this.view!.camera, this.room) };
      toss.plan = planThrow([p.x, p.y, p.z], spot.pos, room, spot.pos[1] + (THROWN_GIFT.h / 2) * spot.scale);
      toss.launchK = k;
    }
    const s = giftAt(k, toss.plan, toss.launchK);
    gift.visible = s.visible;
    if (gift.visible) {
      gift.position.set(...s.pos);
      gift.rotation.set(s.rot[0], spot.yaw + s.rot[1], s.rot[2]);
      for (const c of gift.children) ((c as Mesh).material as MeshLambertMaterial).opacity = s.opacity;
    }
    const f = this.landFlash!;
    f.visible = s.sparkle > 0.01;
    if (f.visible) {
      f.position.set(spot.pos[0], spot.pos[1] + 0.12 * spot.scale, spot.pos[2]);
      f.scale.setScalar((0.35 + 0.5 * (1 - s.sparkle)) * spot.scale);
      (f.material as SpriteMaterial).opacity = s.sparkle;
    }
  }

  private setBody(b: { holder: Group; length: number }, model: boolean, clips: AnimationClip[] = []) {
    this.dropBody();
    let mixer: AnimationMixer | undefined;
    let trot: AnimationAction | undefined;
    let wave: AnimationAction | undefined;
    const clip = clips.find((c) => c.name === "trot") ?? clips[0];
    const waveClip = clips.find((c) => c.name === "wave");
    if (model && clip) {
      mixer = new AnimationMixer(b.holder);
      trot = mixer.clipAction(clip).play();
      if (waveClip) {
        wave = mixer.clipAction(waveClip);
        wave.setLoop(LoopOnce, 1);
      }
    }
    const glows = model ? GLOW_NODES.map((n) => b.holder.getObjectByName(n)).filter((o): o is Object3D => !!o) : [];
    b.holder.traverse((o) => (o.raycast = () => {}));
    this.root!.add(b.holder);
    this.body = { ...b, model, mixer, trot, wave, glows, mitten: model ? mittenOf(b.holder) : undefined };
    this.spark!.scale.setScalar(b.length * 1.1);
    this.rescale();
  }

  private useModel(m: SleighModel) {
    this.modelBody ??= centred(cloneSkinned(m.scene) as Group);
    this.setBody(this.modelBody, true, m.clips);
    if (this.root?.visible) {
      const now = performance.now();
      const k = this.still ? 0.4 : this.k(now);
      this.place(k);
      this.paintLights(now, k);
      this.redraw();
    }
  }

  /** Removes the current body; the box sleigh's own geometry and materials go too (the model's are shared). */
  private dropBody() {
    const b = this.body;
    if (!b) return;
    b.mixer?.stopAllAction();
    b.mixer?.uncacheRoot(b.holder);
    b.holder.removeFromParent();
    if (!b.model)
      b.holder.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose();
        (m.material as { dispose?: () => void } | undefined)?.dispose?.();
      });
    this.body = undefined;
  }

  /** The team fills a bit over a quarter of the frame's width at the close pass. */
  private rescale() {
    if (!this.body || !this.flight || !this.view) return;
    // sized as the whole team (the box sleigh alone is about a third of it, as the model's sleigh)
    this.scale = sleighScale(this.flight.closest, this.view.fov, this.view.aspect, this.body.model ? this.body.length : TEAM_LENGTH);
  }

  /** The sleigh at a fraction of its flight: on the path, heading along it, banking into the turns. */
  private place(k: number) {
    const p = this.flight!.pose(k);
    const r = this.root!;
    r.position.set(...p.pos);
    r.rotation.set(this.still ? 0 : p.roll, p.yaw, this.still ? 0 : p.pitch, "YZX");
    r.scale.setScalar(this.scale);
    const fx = this.still ? { body: 1, spark: 0, star: 0, starScale: 0 } : exitFx(k);
    this.body?.holder.scale.setScalar(Math.max(1e-3, fx.body));
    const sm = this.spark!.material as SpriteMaterial;
    sm.opacity = this.still ? 0.35 : k >= 0.87 ? fx.spark : Math.max(0.3 + 0.7 * (1 - smooth(0.12, 0.32, k)), fx.spark);
    const len = this.body?.length ?? 1;
    this.spark!.scale.setScalar(len * 1.1 * (1 - 0.5 * smooth(0.8, 0.87, k)));
    const star = this.star!;
    star.visible = fx.star > 0.01;
    if (star.visible) {
      star.scale.setScalar(len * 1.1 * fx.starScale);
      (star.material as SpriteMaterial).opacity = fx.star;
    }
    r.updateMatrixWorld(true);
  }

  /** The lantern and the bells: on the model's glow nodes, twinkling (steady when still), gone as it shrinks away. */
  private paintLights(now: number, k: number) {
    const lights = this.lights!;
    const glows = this.body?.glows ?? [];
    lights.visible = glows.length > 0;
    if (!lights.visible) return;
    const g = lights.geometry;
    const pos = g.getAttribute("position") as BufferAttribute;
    const col = g.getAttribute("color") as BufferAttribute;
    const fade = this.still ? 1 : exitFx(k).body;
    const t = this.still ? 0.8 : now / 1000;
    const p = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      const node = glows[i];
      if (!node) {
        col.setXYZ(i, 0, 0, 0);
        continue;
      }
      node.getWorldPosition(p);
      pos.setXYZ(i, p.x, p.y, p.z);
      const c = i === 0 ? LANTERN : BELL;
      const v = glowLevel(i, t) * fade;
      col.setXYZ(i, c.r * v, c.g * v, c.b * v);
    }
    (lights.material as PointsMaterial).size = this.scale;
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  /** The tree star's flash at the finale: a four-point star swelling and fading on the spot. */
  private paintFinale(k: number) {
    const f = finaleFlash(k);
    const flash = this.flash!;
    flash.visible = f > 0.01;
    if (!flash.visible) return;
    flash.position.set(...this.spot);
    flash.scale.setScalar(1.4 + 1.8 * (1 - f));
    (flash.material as SpriteMaterial).opacity = f;
  }

  /** The finale's rain: sparkles falling on the spot from a little above it, gone just below it. */
  private rain(now: number, dt: number) {
    const n = (this.dust!.geometry.getAttribute("position") as BufferAttribute).count;
    const t = now / 1000;
    const count = Math.min(12, Math.max(1, Math.round(Math.max(dt, 0.033) * n * 0.5)));
    const [sx, sy, sz] = this.spot;
    for (let j = 0; j < count; j++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 0.45;
      const y = sy + 0.7 + Math.random() * 0.6;
      const vy = -0.7 - Math.random() * 0.4;
      const m = { born: t, life: Math.max(0.4, (y - (sy - 0.45)) / -vy), x: sx + Math.cos(a) * r, y, z: sz + Math.sin(a) * r, vx: -Math.cos(a) * 0.05, vy, vz: -Math.sin(a) * 0.05, c: RAIN[this.next % RAIN.length]! };
      if (this.motes.length < n) this.motes.push(m);
      else this.motes[this.next % n] = m;
      this.next++;
    }
  }

  private paintRibbon(k: number) {
    const s = ribbonStrip(this.flight!, k, this.view!.camera, { segments: RIBBON, seconds: 2, width: 0.32 * this.scale });
    const g = this.ribbon!.geometry;
    (g.getAttribute("position") as BufferAttribute).copyArray(s.positions).needsUpdate = true;
    (g.getAttribute("color") as BufferAttribute).copyArray(s.colors).needsUpdate = true;
  }

  private paintGround(k: number) {
    const g = groundGlow(this.flight!.pose(k).pos, this.room);
    const glow = this.glow!;
    const shade = this.shade!;
    glow.visible = shade.visible = g.strength > 0.01;
    if (!glow.visible) return;
    glow.position.set(g.x, 0.03, g.z);
    glow.scale.setScalar(g.radius * 2.6);
    (glow.material as MeshBasicMaterial).opacity = 0.75 * g.strength;
    shade.position.set(g.x, 0.025, g.z);
    shade.scale.setScalar(g.radius * 1.1);
    (shade.material as MeshBasicMaterial).opacity = 0.4 * g.strength;
  }

  /** New motes behind the sleigh, falling slowly towards the room; each fades out before the floor. */
  private emit(now: number) {
    const n = (this.dust!.geometry.getAttribute("position") as BufferAttribute).count;
    const t = now / 1000;
    const back = this.root!.localToWorld(new Vector3(-(this.body?.length ?? 1) * 0.45, 0.3, 0));
    const rate = n / DUST_LIFE; // keeps the pool about full
    const count = Math.min(16, Math.max(1, Math.round(((now - (this.lastEmit || now - 33)) / 1000) * rate)));
    this.lastEmit = now;
    for (let j = 0; j < count; j++) {
      const vy = -0.25 - Math.random() * 0.25;
      const life = Math.min(DUST_LIFE, Math.max(0.4, (back.y - 0.6) / -vy)); // gone 0.6 m above the floor
      const m = {
        born: t - (j / count) * 0.03,
        life,
        x: back.x + (Math.random() - 0.5) * 0.25 * this.scale,
        y: back.y + (Math.random() - 0.5) * 0.15 * this.scale,
        z: back.z + (Math.random() - 0.5) * 0.25 * this.scale,
        vx: (Math.random() - 0.5) * 0.2,
        vy,
        vz: (Math.random() - 0.5) * 0.2,
        c: SPARKLE[this.next % SPARKLE.length]!,
      };
      if (this.motes.length < n) this.motes.push(m);
      else this.motes[this.next % n] = m;
      this.next++;
    }
  }

  private paintDust(now: number) {
    const t = now / 1000;
    const g = this.dust!.geometry;
    const pos = g.getAttribute("position") as BufferAttribute;
    const col = g.getAttribute("color") as BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const m = this.motes[i];
      if (!m) {
        col.setXYZ(i, 0, 0, 0);
        continue;
      }
      const age = t - m.born;
      const left = Math.max(0, 1 - age / m.life);
      pos.setXYZ(i, m.x + m.vx * age, m.y + m.vy * age, m.z + m.vz * age);
      const tw = left * (0.55 + 0.45 * Math.abs(Math.sin(age * 7 + i * 1.3)));
      col.setXYZ(i, m.c.r * tw, m.c.g * tw, m.c.b * tw);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  private clearDust() {
    const col = this.dust!.geometry.getAttribute("color") as BufferAttribute;
    (col.array as Float32Array).fill(0);
    col.needsUpdate = true;
  }

  /** Still: a fixed scatter of sparkles behind the hovering sleigh (the rest of the dust stays dark). */
  private scatter() {
    this.clearDust();
    const g = this.dust!.geometry;
    const pos = g.getAttribute("position") as BufferAttribute;
    const col = g.getAttribute("color") as BufferAttribute;
    const len = (this.body?.length ?? 1) * this.scale;
    const back = this.root!.localToWorld(new Vector3(-(this.body?.length ?? 1) * 0.45, 0.3, 0));
    const dir = new Vector3(-1, 0, 0).applyQuaternion(this.root!.quaternion);
    for (let i = 0; i < Math.min(STILL_SPARKLES, pos.count); i++) {
      const f = i / STILL_SPARKLES;
      const c = SPARKLE[i % SPARKLE.length]!.clone().multiplyScalar(1 - f * 0.8);
      const p = back.clone().addScaledVector(dir, f * len * 1.2);
      pos.setXYZ(i, p.x, p.y - f * 0.25 * len + Math.sin(i * 2.3) * 0.06 * len, p.z + Math.cos(i * 1.7) * 0.1 * len);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}
