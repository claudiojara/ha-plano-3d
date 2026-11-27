/**
 * EXPERIMENTAL `experimental_style: pixel` (a proof of concept, not a stable option): the scene is drawn into a
 * small render target (one texel per block of ~3 CSS px), then one full-screen quad of our own (no
 * EffectComposer) tone-maps it, posterizes each channel to a few levels with a 4×4 Bayer dither, darkens the
 * silhouettes where the depth jumps, and blows each texel up to an exact block of device pixels (nearest).
 *
 * The canvas keeps its CSS size and the camera its projection, so picking, markers and panels are untouched:
 * only for the low-resolution pass is the projection stretched so the target's whole blocks line up with the
 * canvas from its bottom-left corner (the last row and column of blocks may run past the edge).
 *
 * It draws only when the scene asks for a frame (0 fps at rest is kept); in Modo ahorro the pixel ratio is 1.
 */
import {
  DepthTexture,
  HalfFloatType,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";

/** CSS px per pixel-art texel: 3 on a desktop-sized card, 2.5 on a narrow (phone) one. */
export const pixelBlockCss = (cssWidth: number): number => (cssWidth < 600 ? 2.5 : 3);

/**
 * The low-resolution grid for a drawing buffer of `bufW` × `bufH` device px: a block of whole device px (at
 * least 2), the target's size in texels (enough whole blocks to cover the buffer), and how much of the
 * target the canvas shows (sx, sy ≤ 1: the projection is squeezed by that much so the two line up).
 */
export function pixelGrid(bufW: number, bufH: number, blockCss: number, dpr: number): { block: number; w: number; h: number; sx: number; sy: number } {
  const block = Math.max(2, Math.round(blockCss * dpr));
  const w = Math.max(1, Math.ceil(bufW / block));
  const h = Math.max(1, Math.ceil(bufH / block));
  return { block, w, h, sx: bufW / (w * block), sy: bufH / (h * block) };
}

/** posterize: steps of the hue (each channel over the brightness) and levels of the brightness, in sRGB */
export const PIXEL_LEVELS = 6;
export const PIXEL_VALUE_LEVELS = 8;
/** how strong the Bayer dither is, as a fraction of one posterize step */
export const PIXEL_DITHER = 0.5;

const VERT = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform float block;
uniform vec2 size;
uniform float near;
uniform float far;
uniform float levels;
uniform float valueLevels;
uniform float edge;
uniform float dither;

const float BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);

// 1 / view depth: affine in screen space over a plane, so its Laplacian is ~0 on any flat surface (a floor seen
// at a grazing angle too) and large only where the depth jumps
float invDepth(ivec2 p) {
  p = clamp(p, ivec2(0), ivec2(size) - 1);
  return -1.0 / perspectiveDepthToViewZ(texelFetch(tDepth, p, 0).x, near, far);
}

void main() {
  ivec2 p = ivec2(floor(gl_FragCoord.xy / block));
  vec4 src = texelFetch(tColor, p, 0);
  if (src.a <= 0.0) {
    gl_FragColor = vec4(0.0);
    return;
  }
  // the target holds linear, premultiplied colour (no tone mapping off-screen): un-premultiply, tone-map, sRGB
  // (a float target does not clamp alpha: additive halos and pools can push it past 1)
  vec3 c = src.rgb / min(src.a, 1.0);
  #ifdef TONE_MAPPING
  c = toneMapping(c);
  #endif
  c = linearToOutputTexel(vec4(clamp(c, 0.0, 1.0), 1.0)).rgb;

  // outline: this texel is the near side of a depth jump (its neighbours, on average, much farther away or empty)
  float c0 = invDepth(p);
  float lap = invDepth(p + ivec2(1, 0)) + invDepth(p - ivec2(1, 0)) + invDepth(p + ivec2(0, 1)) + invDepth(p - ivec2(0, 1)) - 4.0 * c0;
  float line = step(edge, -lap / c0);
  c *= 1.0 - 0.55 * line;

  // posterize: the brightness (max channel) in a few levels with an ordered Bayer 4x4 dither indexed in
  // low-resolution texels (at a fraction of a step: a softer pattern), the hue (channels over the brightness) in a
  // few steps without dither, so gradients band in value without coloured speckles
  float v = max(max(c.r, c.g), c.b);
  if (v > 0.0) {
    vec3 hue = floor(c / v * (levels - 1.0) + 0.5) / (levels - 1.0);
    float b = 0.5 + dither * ((BAYER[(p.y % 4) * 4 + (p.x % 4)] + 0.5) / 16.0 - 0.5);
    float vq = clamp(floor(v * (valueLevels - 1.0) + b) / (valueLevels - 1.0), 0.0, 1.0);
    c = hue * vq;
  }

  float a = src.a > 0.98 ? 1.0 : src.a;
  gl_FragColor = vec4(c * a, a);
}`;

export class PixelPass {
  private target: WebGLRenderTarget;
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly quadScene = new Scene();
  private readonly quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private grid = { block: 3, w: 1, h: 1, sx: 1, sy: 1 };
  private readonly squeeze = new Matrix4();
  private readonly saved = new Matrix4();
  private readonly savedInverse = new Matrix4();
  /** draw calls and triangles of the last low-resolution scene pass (renderer.info resets on every render) */
  stats = { calls: 0, triangles: 0 };

  constructor() {
    this.target = this.makeTarget(1, 1);
    const material = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        block: { value: 3 },
        size: { value: [1, 1] },
        near: { value: 0.1 },
        far: { value: 60 },
        levels: { value: PIXEL_LEVELS },
        valueLevels: { value: PIXEL_VALUE_LEVELS },
        edge: { value: 0.035 },
        dither: { value: PIXEL_DITHER },
      },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), material);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  private makeTarget(w: number, h: number): WebGLRenderTarget {
    const depthTexture = new DepthTexture(w, h, UnsignedIntType);
    depthTexture.minFilter = depthTexture.magFilter = NearestFilter;
    return new WebGLRenderTarget(w, h, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true, depthTexture, generateMipmaps: false });
  }

  /** The canvas's drawing buffer and CSS width changed (or the pixel ratio did). */
  setSize(bufW: number, bufH: number, cssWidth: number, dpr: number) {
    const g = pixelGrid(bufW, bufH, pixelBlockCss(cssWidth), dpr);
    this.grid = g;
    if (this.target.width !== g.w || this.target.height !== g.h) {
      this.target.dispose();
      this.target = this.makeTarget(g.w, g.h);
      const u = this.quad.material.uniforms;
      u.tColor.value = this.target.texture;
      u.tDepth.value = this.target.depthTexture;
    }
    const u = this.quad.material.uniforms;
    u.block.value = g.block;
    u.size.value = [g.w, g.h];
    // clip x' = sx·x + (sx − 1)·w: the canvas's left/bottom edge stays put, its right/top edge lands at sx of the target
    this.squeeze.set(g.sx, 0, 0, g.sx - 1, 0, g.sy, 0, g.sy - 1, 0, 0, 1, 0, 0, 0, 0, 1);
  }

  /** Target size (texels) and block (device px), for the harness's numbers. */
  get size(): { w: number; h: number; block: number } {
    return { w: this.grid.w, h: this.grid.h, block: this.grid.block };
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    this.saved.copy(camera.projectionMatrix);
    this.savedInverse.copy(camera.projectionMatrixInverse);
    camera.projectionMatrix.premultiply(this.squeeze);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    this.stats = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    camera.projectionMatrix.copy(this.saved);
    camera.projectionMatrixInverse.copy(this.savedInverse);
    const u = this.quad.material.uniforms;
    u.near.value = camera.near;
    u.far.value = camera.far;
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
  }

  dispose() {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
