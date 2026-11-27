/**
 * Three.js side of "Impresora": builds a figure from its primitives (merged per filament color) with a
 * material patch that reveals it bottom-up (fragments above the current layer are discarded), glows on
 * the layer being printed and shows layer banding by world height. Everything is freed by dispose().
 */
import {
  MeshBasicMaterial,
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SEG, figureParts, partBounds, type Part } from "./printer";

export interface PrintJob {
  group: Group;
  /** world Y of the current layer top (fragments above it are not drawn) */
  reveal: { value: number };
  /** 1 while printing: the current layer glows */
  hot: { value: number };
  height: number;
  dispose(): void;
}

export function partGeometry(p: Part): BufferGeometry {
  const [a, b, c] = p.size;
  const g =
    p.shape === "box"
      ? new BoxGeometry(a, b, c)
      : p.shape === "sphere"
        ? new SphereGeometry(1, SEG.sphere[0], SEG.sphere[1]).scale(a, b, c)
        : p.shape === "cyl"
          ? new CylinderGeometry(a, c, b, SEG.cyl)
          : new ConeGeometry(a, b, SEG.cone);
  const m = new Matrix4().makeRotationFromEuler(new Euler(...(p.rot ?? [0, 0, 0])));
  m.setPosition(...p.pos);
  return g.applyMatrix4(m);
}

/** Bottom-up reveal, hot current layer and layer banding, by world height. */
function patch(mat: MeshStandardMaterial, reveal: { value: number }, hot: { value: number }) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uReveal = reveal;
    sh.uniforms.uHot = hot;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vWy;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWy = (modelMatrix * vec4(transformed, 1.0)).y;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vWy;\nuniform float uReveal;\nuniform float uHot;")
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (vWy > uReveal) discard;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 0.9 + 0.1 * step(0.5, fract(vWy / 0.0016));")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.55, 0.2) * 2.5 * uHot * (1.0 - smoothstep(0.0, 0.0025, uReveal - vWy));",
      );
  };
  mat.customProgramCacheKey = () => "print-reveal";
}

export function buildFigure(id: string): PrintJob {
  const parts = figureParts(id);
  const reveal = { value: 0 };
  const hot = { value: 1 };
  const group = new Group();
  const byColor = new Map<number, BufferGeometry[]>();
  for (const p of parts) byColor.set(p.color, [...(byColor.get(p.color) ?? []), partGeometry(p)]);
  const meshes: Mesh[] = [];
  for (const [color, geos] of byColor) {
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    // double-sided: the cut at the current layer does not look hollow
    const mat = new MeshStandardMaterial({ color, roughness: 0.55, side: DoubleSide });
    patch(mat, reveal, hot);
    const mesh = new Mesh(merged, mat);
    meshes.push(mesh);
    group.add(mesh);
  }
  return {
    group,
    reveal,
    hot,
    height: partBounds(parts).max[1],
    dispose() {
      for (const m of meshes) {
        m.geometry.dispose();
        (m.material as MeshStandardMaterial).dispose();
      }
    },
  };
}

/** Plain (non-printing) model from primitives, merged per colour; `glow` parts are unlit. */
export function buildParts(parts: Part[]): { group: Group; materials: Map<number, MeshStandardMaterial | MeshBasicMaterial>; dispose(): void } {
  const group = new Group();
  const byKey = new Map<string, { color: number; glow: boolean; geos: BufferGeometry[] }>();
  for (const p of parts) {
    const key = `${p.color}:${p.glow ? 1 : 0}`;
    const e = byKey.get(key) ?? { color: p.color, glow: !!p.glow, geos: [] };
    e.geos.push(partGeometry(p));
    byKey.set(key, e);
  }
  const materials = new Map<number, MeshStandardMaterial | MeshBasicMaterial>();
  const meshes: Mesh[] = [];
  for (const { color, glow, geos } of byKey.values()) {
    const geo = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    const mat = glow ? new MeshBasicMaterial({ color, toneMapped: false }) : new MeshStandardMaterial({ color, roughness: 0.7, flatShading: true });
    materials.set(color, mat);
    const m = new Mesh(geo, mat);
    meshes.push(m);
    group.add(m);
  }
  return {
    group,
    materials,
    dispose() {
      for (const m of meshes) {
        m.geometry.dispose();
        (m.material as MeshStandardMaterial).dispose();
      }
    },
  };
}
