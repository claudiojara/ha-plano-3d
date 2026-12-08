/**
 * `xmas.moment`: a generic low-poly sleigh (original geometry: a curled box body, two runners, a sack of presents)
 * crosses over the roof in SLEIGH_MS with a trail of sparkles. Built the first time it flies, kept hidden after.
 * With reduced motion or Modo ahorro it does not move: it hovers over the middle of the room for the same time.
 */
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Points, PointsMaterial, Texture, Vector3, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SLEIGH_MS, sleighPose } from "./xmas";

type ToWorld = (x: number, y: number, z: number) => Vector3;

const TRAIL = 56;
const TRAIL_LIFE = 1.8; // s
const SPARKLE = [new Color(0xffd36b), new Color(0xfff4d6), new Color(0xffb347)];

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

export class SleighLayer {
  private root?: Group;
  private trail?: Points;
  private seeds: { born: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; c: Color }[] = [];
  private start = 0;
  private still = false;
  private last = 0;
  private next = 0;

  constructor(
    private parent: Object3D,
    private w: ToWorld,
    private glowTex: Texture,
    private room: { length: number; depth: number; height: number },
  ) {}

  get flying(): boolean {
    return !!this.root?.visible;
  }

  /** Sends the sleigh (again, from the start). `still`: no motion, it hovers over the middle. */
  fly(now: number, still: boolean) {
    this.build();
    this.start = now;
    this.still = still;
    this.last = 0;
    this.lastEmit = 0;
    this.seeds = [];
    this.root!.visible = true;
    this.trail!.visible = true;
    this.place(still ? 0.5 : 0);
    if (still) this.scatter();
  }

  stop() {
    if (this.root) this.root.visible = false;
    if (this.trail) this.trail.visible = false;
  }

  /** ~30 fps while flying. */
  update(now: number): { draw: boolean; keep: boolean } {
    if (!this.root?.visible) return { draw: false, keep: false };
    const k = (now - this.start) / SLEIGH_MS;
    if (k >= 1) {
      this.stop();
      return { draw: true, keep: false };
    }
    if (this.still) return { draw: false, keep: true };
    if (now - this.last < 33) return { draw: false, keep: true };
    this.last = now;
    this.place(k);
    this.emit(now);
    this.paintTrail(now);
    return { draw: true, keep: true };
  }

  dispose() {
    for (const o of [this.root, this.trail]) {
      if (!o) continue;
      o.removeFromParent();
      o.traverse((c) => {
        const m = c as Mesh;
        m.geometry?.dispose();
        const mat = m.material as { dispose?: () => void } | undefined;
        mat?.dispose?.();
      });
    }
    this.root = this.trail = undefined;
  }

  private build() {
    if (this.root) return;
    const g = new Group();
    const mat = (hex: number, extra: Partial<{ emissive: number; metalness: number; roughness: number }> = {}) => {
      const m = new MeshStandardMaterial({ color: new Color(hex), roughness: extra.roughness ?? 0.55, metalness: extra.metalness ?? 0 });
      if (extra.emissive !== undefined) m.emissive = new Color(extra.emissive).convertSRGBToLinear().multiplyScalar(0.55);
      return m;
    };
    const add = (geo: BufferGeometry, m: MeshStandardMaterial) => {
      const mesh = new Mesh(geo, m);
      mesh.raycast = () => {};
      g.add(mesh);
    };
    add(boxes(BODY), mat(0xb3202a, { emissive: 0x6b0f14 }));
    add(boxes(TRIM), mat(0xe2b13c, { metalness: 0.6, roughness: 0.35, emissive: 0x8a6510 }));
    add(boxes(RUNNERS), mat(0xc9a14a, { metalness: 0.7, roughness: 0.3 }));
    const sack = new IcosahedronGeometry(0.2, 0).scale(1, 0.9, 1).translate(-0.18, 0.6, 0);
    add(sack, mat(0x7a4b2a));
    for (const [b, hex] of GIFTS) add(boxes([b]), mat(hex, { emissive: hex }));
    g.scale.setScalar(0.85);
    g.visible = false;
    this.parent.add(g);
    this.root = g;
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(TRAIL * 3), 3));
    geo.setAttribute("color", new BufferAttribute(new Float32Array(TRAIL * 3), 3));
    const pts = new Points(geo, new PointsMaterial({ size: 0.2, map: this.glowTex, vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
    pts.frustumCulled = false;
    pts.raycast = () => {};
    pts.visible = false;
    this.parent.add(pts);
    this.trail = pts;
  }

  /** The sleigh at a fraction of its flight (room coords -> world; it flies towards +x, nose up with the arc). */
  private place(k: number) {
    const p = sleighPose(k, this.room);
    const at = this.w(p.x, p.y, p.z);
    this.root!.position.copy(at);
    this.root!.rotation.set(0, 0, p.pitch);
    this.root!.updateMatrixWorld(true);
  }

  /** New sparkles at the back of the sleigh (a few every frame), drifting down and back. */
  private lastEmit = 0;
  private emit(now: number) {
    const t = now / 1000;
    const back = this.root!.localToWorld(new Vector3(-0.55, 0.3, 0));
    // ~30 sparkles a second whatever the frame rate (a slow device gets them in bunches)
    const n = Math.min(10, Math.max(1, Math.round(((now - (this.lastEmit || now - 33)) / 1000) * 30)));
    this.lastEmit = now;
    for (let j = 0; j < n; j++) {
      const back2 = back.clone().addScaledVector(new Vector3(-1, 0, 0), (j / n) * 0.3);
      const c = SPARKLE[this.next++ % SPARKLE.length];
      const s = { born: t - (j / n) * 0.05, x: back2.x, y: back2.y, z: back2.z, vx: -0.25 + Math.random() * 0.2, vy: -0.18 - Math.random() * 0.2, vz: (Math.random() - 0.5) * 0.3, c };
      if (this.seeds.length < TRAIL) this.seeds.push(s);
      else this.seeds[this.next % TRAIL] = s;
    }
  }

  /** Each sparkle fades out over TRAIL_LIFE (additive: black is invisible), twinkling on the way. */
  private paintTrail(now: number) {
    const t = now / 1000;
    const pos = this.trail!.geometry.getAttribute("position") as BufferAttribute;
    const col = this.trail!.geometry.getAttribute("color") as BufferAttribute;
    for (let i = 0; i < TRAIL; i++) {
      const s = this.seeds[i];
      if (!s) {
        col.setXYZ(i, 0, 0, 0);
        continue;
      }
      const age = t - s.born;
      const life = Math.max(0, 1 - age / TRAIL_LIFE);
      pos.setXYZ(i, s.x + s.vx * age, s.y + s.vy * age, s.z + s.vz * age);
      const tw = life * (0.6 + 0.4 * Math.abs(Math.sin(age * 9 + i)));
      col.setXYZ(i, s.c.r * tw, s.c.g * tw, s.c.b * tw);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  /** Still: a fixed scatter of sparkles behind the hovering sleigh. */
  private scatter() {
    const pos = this.trail!.geometry.getAttribute("position") as BufferAttribute;
    const col = this.trail!.geometry.getAttribute("color") as BufferAttribute;
    const back = this.root!.localToWorld(new Vector3(-0.55, 0.3, 0));
    for (let i = 0; i < TRAIL; i++) {
      const f = i / TRAIL;
      const c = SPARKLE[i % SPARKLE.length].clone().multiplyScalar(1 - f * 0.8);
      pos.setXYZ(i, back.x - f * 1.6, back.y - f * 0.25 + Math.sin(i * 2.3) * 0.08, back.z + Math.cos(i * 1.7) * 0.12);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}

