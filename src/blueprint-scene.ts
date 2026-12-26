/**
 * `style: blueprint` in the scene (see blueprint.ts for the rules). Applied at render time: for each drawn frame
 * the visible lit meshes get their blueprint twin material (built the first time it is needed, kept, and synced
 * from the original every frame: a lamp changing colour, the wall cutaway fading the originals, blinds, residents,
 * anything created later), their edge lines are drawn from an overlay group, the grid and the blue sheet go
 * behind, and after the render everything is put back. The rest of the scene code only ever sees its own
 * materials, so Modo ahorro's Lambert swap, disposal and live updates work unchanged, and switching back to the
 * normal style is exact. Built only when the style is first used; freed with the scene.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  EdgesGeometry,
  Float32BufferAttribute,
  Fog,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Material,
  Matrix4,
  MeshBasicMaterial,
  type Camera,
  InstancedBufferAttribute,
  type Mesh,
  type Object3D,
  type Scene,
  Vector3,
  type WebGLRenderer,
} from "three";
import { BLUEPRINT, gridOffsets, isMajor, ledColor, lookOf, roleOf, sourceColor, warmth, type RGB, type Role } from "./blueprint";

interface Twin {
  fill: MeshBasicMaterial;
  line: LineBasicMaterial;
  off: () => void;
}

type Lit = Material & { color?: Color; emissive?: Color; emissiveIntensity?: number; vertexColors: boolean };

const BASE_COMPILE = Material.prototype.onBeforeCompile;
const rgb = (c: Color): RGB => [c.r, c.g, c.b];

/** grid extent (metres from the room's centre) */
const GRID_HALF = 30;
/** grid height: just under the room's base slab */
const GRID_Y = -0.15;

export class BlueprintStyle {
  private twins = new Map<Material, Twin>();
  private edges = new Map<BufferGeometry, { geo: EdgesGeometry; off: () => void }>();
  /** instanced meshes (the board games): their edges baked from the instance matrices */
  private instanced = new Map<InstancedMesh, { geo: BufferGeometry; count: number; version: number }>();
  private lines = new WeakMap<Mesh, LineSegments>();
  /** addressable strips (tagged `leds`): their blueprint colours, rewritten each frame from the live ones */
  private leds = new Map<InstancedMesh, InstancedBufferAttribute>();
  private ledLine = new LineBasicMaterial({ color: BLUEPRINT.edge, toneMapped: false, fog: false, transparent: true, opacity: BLUEPRINT.edgeOpacity, depthWrite: false });
  private overlay = new Group();
  private grid: LineSegments[] = [];
  private background = new Color(BLUEPRINT.background);
  private fog = new Fog(BLUEPRINT.background, 20, 40);
  private fillColor = new Color(BLUEPRINT.fill);
  private warm = new Color(BLUEPRINT.warm);
  /** room radius (m): the fog only starts behind the whole room */
  private readonly radius: number;

  /** `length` × `depth`: the room's size (m); the grid's lines go through its corners. */
  constructor(length: number, depth: number) {
    this.radius = Math.hypot(length, depth) / 2 + 1;
    this.overlay.name = "blueprint-edges";
    this.buildGrid(-length / 2, -depth / 2);
  }

  private buildGrid(ox: number, oz: number) {
    const minor: number[] = [];
    const major: number[] = [];
    const xs = gridOffsets(GRID_HALF, 0.25, ox);
    const zs = gridOffsets(GRID_HALF, 0.25, oz);
    for (const x of xs) (isMajor(x, ox) ? major : minor).push(x, GRID_Y, -GRID_HALF, x, GRID_Y, GRID_HALF);
    for (const z of zs) (isMajor(z, oz) ? major : minor).push(-GRID_HALF, GRID_Y, z, GRID_HALF, GRID_Y, z);
    for (const [pos, color] of [
      [minor, BLUEPRINT.gridMinor],
      [major, BLUEPRINT.gridMajor],
    ] as const) {
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(pos, 3));
      const l = new LineSegments(g, new LineBasicMaterial({ color, toneMapped: false, fog: true }));
      l.raycast = () => {};
      l.renderOrder = -1;
      this.grid.push(l);
    }
  }

  /** The material's role this frame and its twin (built on first use), synced; null: drawn as it is. */
  private twinFor(mat: Material): { role: Role; twin?: Twin } {
    const m = mat as Lit;
    const em = m.emissive ? Math.max(m.emissive.r, m.emissive.g, m.emissive.b) * (m.emissiveIntensity ?? 1) : 0;
    const role = roleOf({
      type: mat.type,
      tag: mat.userData.blueprint,
      visible: mat.visible,
      colorWrite: mat.colorWrite,
      additive: mat.blending === AdditiveBlending,
      // (a resident's soft light is off in the drawing: nothing to lose)
      custom: mat.onBeforeCompile !== BASE_COMPILE && !mat.userData.softLit,
      transparent: mat.transparent,
      opacity: mat.opacity,
      emissive: em,
    });
    if (role === "keep" || role === "hide") return { role };
    let twin = this.twins.get(mat);
    if (!twin) {
      const fill = new MeshBasicMaterial({ toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const line = new LineBasicMaterial({ color: BLUEPRINT.edge, toneMapped: false, fog: false, transparent: true, depthWrite: false });
      const onDispose = () => this.dropTwin(mat);
      mat.addEventListener("dispose", onDispose);
      twin = { fill, line, off: () => mat.removeEventListener("dispose", onDispose) };
      this.twins.set(mat, twin);
    }
    const w = role === "light" ? warmth(em, mat.userData.blueprint === "light") : 0;
    const look = lookOf(role, mat.transparent, mat.opacity, w);
    const { fill, line } = twin;
    if (role === "light" && m.emissive) fill.color.setRGB(...sourceColor(rgb(this.fillColor), rgb(this.warm), rgb(m.emissive), w));
    else fill.color.copy(this.fillColor);
    fill.opacity = look.fill;
    fill.transparent = look.fill < 0.999;
    fill.depthWrite = mat.depthWrite && role !== "glass";
    fill.side = mat.side;
    const vc = role === "surface" && !!m.vertexColors; // the furniture's per-face shading keeps pieces apart
    if (fill.vertexColors !== vc) {
      fill.vertexColors = vc;
      fill.needsUpdate = true;
    }
    line.opacity = look.edge;
    return { role, twin };
  }

  private dropTwin(mat: Material) {
    const t = this.twins.get(mat);
    if (!t) return;
    t.off();
    t.fill.dispose();
    t.line.dispose();
    this.twins.delete(mat);
  }

  /** Edge lines of a mesh's geometry (shared by every mesh using it), freed with the geometry. */
  private edgesOf(mesh: Mesh): BufferGeometry {
    if (mesh instanceof InstancedMesh) return this.instancedEdges(mesh);
    const src = mesh.geometry;
    let e = this.edges.get(src);
    if (!e) {
      const geo = new EdgesGeometry(src, BLUEPRINT.edgeAngle);
      const onDispose = () => {
        geo.dispose();
        src.removeEventListener("dispose", onDispose);
        this.edges.delete(src);
      };
      src.addEventListener("dispose", onDispose);
      e = { geo, off: () => src.removeEventListener("dispose", onDispose) };
      this.edges.set(src, e);
    }
    return e.geo;
  }

  private instancedEdges(mesh: InstancedMesh): BufferGeometry {
    const cur = this.instanced.get(mesh);
    if (cur && cur.count === mesh.count && cur.version === mesh.instanceMatrix.version) return cur.geo;
    cur?.geo.dispose();
    const one = new EdgesGeometry(mesh.geometry, BLUEPRINT.edgeAngle);
    const p = one.getAttribute("position");
    const out = new Float32Array(p.count * 3 * mesh.count);
    const m = new Matrix4();
    const v = new Vector3();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      for (let j = 0; j < p.count; j++) {
        v.fromBufferAttribute(p, j).applyMatrix4(m);
        out.set([v.x, v.y, v.z], (i * p.count + j) * 3);
      }
    }
    one.dispose();
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(out, 3));
    this.instanced.set(mesh, { geo, count: mesh.count, version: mesh.instanceMatrix.version });
    return geo;
  }

  /** The strip's colours for this frame: dark LEDs in the sheet's blue, lit ones as they are. */
  private ledColors(mesh: InstancedMesh, live: InstancedBufferAttribute): InstancedBufferAttribute {
    let out = this.leds.get(mesh);
    if (!out || out.count !== live.count) {
      out = new InstancedBufferAttribute(new Float32Array(live.count * 3), 3);
      this.leds.set(mesh, out);
      mesh.addEventListener("dispose", () => this.leds.delete(mesh));
    }
    const fill = rgb(this.fillColor);
    for (let i = 0; i < live.count; i++) out.setXYZ(i, ...ledColor([live.getX(i), live.getY(i), live.getZ(i)], fill));
    out.needsUpdate = true;
    return out;
  }

  private ledEdges(mesh: InstancedMesh): LineSegments {
    let l = this.lines.get(mesh);
    if (!l) {
      l = new LineSegments(undefined, this.ledLine);
      l.matrixAutoUpdate = false;
      l.raycast = () => {};
      this.lines.set(mesh, l);
    }
    l.geometry = this.instancedEdges(mesh);
    l.matrix.copy(mesh.matrixWorld);
    return l;
  }

  private lineFor(mesh: Mesh, twin: Twin): LineSegments {
    let l = this.lines.get(mesh);
    if (!l) {
      l = new LineSegments(undefined, twin.line);
      l.matrixAutoUpdate = false;
      l.raycast = () => {};
      this.lines.set(mesh, l);
    }
    l.geometry = this.edgesOf(mesh);
    l.material = twin.line;
    l.matrix.copy(mesh.matrixWorld);
    l.renderOrder = mesh.renderOrder;
    return l;
  }

  /** Draws one frame of the scene as a blueprint (the scene is left exactly as it was). `target`: the orbit centre. */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, target: Vector3) {
    scene.updateMatrixWorld();
    const swapped: [Mesh, Material][] = [];
    const hidden: Object3D[] = [];
    const colors: [InstancedMesh, InstancedBufferAttribute][] = [];
    const dimmed = new Map<Material, number>();
    scene.traverseVisible((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      if (mesh.userData.blueprint === "hide") return void hidden.push(mesh);
      const mat = mesh.material;
      if (Array.isArray(mat)) return;
      // a decal tuned for the lit room (the wall light's washes): softer on the blue sheet
      const k = mesh.userData.blueprintOpacity;
      if (typeof k === "number" && !dimmed.has(mat)) {
        dimmed.set(mat, mat.opacity);
        mat.opacity *= k;
      }
      if (mat.userData.blueprint === "leds" && mesh instanceof InstancedMesh && mesh.instanceColor) {
        colors.push([mesh, mesh.instanceColor]);
        mesh.instanceColor = this.ledColors(mesh, mesh.instanceColor);
        this.overlay.add(this.ledEdges(mesh));
        return;
      }
      const { role, twin } = this.twinFor(mat);
      if (role === "hide") return void hidden.push(mesh);
      if (!twin) return;
      swapped.push([mesh, mat]);
      mesh.material = twin.fill;
      if (mesh instanceof InstancedMesh && mesh.instanceColor) {
        colors.push([mesh, mesh.instanceColor]);
        mesh.instanceColor = null; // one blue for every box, the edges tell them apart
      }
      if (twin.line.opacity > 0.01) this.overlay.add(this.lineFor(mesh, twin));
    });
    for (const o of hidden) o.visible = false;
    const bg = scene.background;
    const fog = scene.fog;
    scene.background = this.background;
    const d = camera.position.distanceTo(target);
    this.fog.near = d + this.radius;
    this.fog.far = this.fog.near + 18;
    scene.fog = this.fog;
    scene.add(this.overlay, ...this.grid);
    try {
      renderer.render(scene, camera);
    } finally {
      scene.remove(this.overlay, ...this.grid);
      this.overlay.clear();
      scene.background = bg;
      scene.fog = fog;
      for (const o of hidden) o.visible = true;
      for (const [mesh, mat] of swapped) mesh.material = mat;
      for (const [mesh, c] of colors) mesh.instanceColor = c;
      for (const [mat, o] of dimmed) mat.opacity = o;
    }
  }

  dispose() {
    for (const mat of [...this.twins.keys()]) this.dropTwin(mat);
    for (const e of this.edges.values()) {
      e.off();
      e.geo.dispose();
    }
    this.edges.clear();
    for (const e of this.instanced.values()) e.geo.dispose();
    this.leds.clear();
    this.ledLine.dispose();
    this.instanced.clear();
    for (const l of this.grid) {
      l.geometry.dispose();
      (l.material as Material).dispose();
    }
    this.grid = [];
  }
}
