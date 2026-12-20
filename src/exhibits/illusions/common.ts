/** Shared by the hall of illusions: the marked spot, meshes made of flat polygons, warped models and a small plane mirror. */
import { viewReady } from '../../rendering/views';
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { Experiment } from '../../experiments/experiment';
import { L } from '../../core/i18n';
import type { ModelKit } from '../../geometry/kit';
import type { L10n } from '../../core/types';
import type { V3 } from '../../geometry/primitives';
import { normal, type Face, type P3 } from '../../science/perspective';

/** Eye height of a standing visitor (src/physics/player.ts). */
export const EYE = 1.66;

/** An exhibit with one marked spot. Whoever stops on the mark is drawn gently to its exact centre, so the eye is where the geometry wants it. */
export abstract class SpotExhibit extends Experiment {
  private w = new THREE.Vector3(); private l = new THREE.Vector3();
  /** Spot in exhibit coordinates (the eye is EYE above it). */
  protected get spot(): [number, number] { const v = this.def.view!; return [v.x, v.z]; }
  get eye(): P3 { const [x, z] = this.spot; return [x, EYE, z]; }
  /** True while the visitor stands on the mark. */
  onSpot = false;
  /** Brass ring and shoe prints let into the floor, pointing at the exhibit. */
  protected markSpot(k: ModelKit, o: { text?: boolean; peep?: number } = {}): void {
    const [x, z] = this.spot, g = k.at(x, 0, z, 0, Math.atan2(x, z), 0);
    g.lathe('brass', [[0.315, 0.001], [0.315, 0.0045], [0.33, 0.0055], [0.345, 0.0045], [0.345, 0.001]], [0, 0, 0], { seg: 72 });
    g.lathe('marbleBlack', [[0.315, 0.0022], [0, 0.0022]], [0, 0, 0], { seg: 72 });
    for (const s of [-1, 1]) {
      const sole: [number, number][] = [], heel: [number, number][] = [];
      for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); sole.push([s * (0.004 + 0.004 * q) + c * (0.044 + 0.006 * q) * (c * s > 0 ? 1 : 0.92), 0.05 + q * 0.085]); heel.push([c * 0.033, -0.088 + q * 0.04]); }
      for (const p of [sole, heel]) g.extrude('brass', p, 0.0032, [s * 0.078, 0.001, 0.012], { r: [-Math.PI / 2, 0, -s * 0.12], bevel: 0.001 });
    }
    if (o.text !== false) g.label(L('СМОТРЕТЬ ОТСЮДА', 'LOOK FROM HERE'), [0, 0.0062, 0.25], 0.032, { r: [-Math.PI / 2, 0, 0], weight: 700 });
    if (o.peep) this.peep(g, o.peep);
  }
  /** Chin rest on a slim column, `d` metres in front of the eye: it fixes the head without hiding the view. */
  private peep(g: ModelKit, d: number): void {
    g.lathe('steelDark', [[0.14, 0], [0.14, 0.012], [0.125, 0.022], [0.034, 0.035], [0.024, 0.06]], [0, 0, -d], { seg: 32 }); g.cyl('brass', 0.014, 1.2, [0, 0.64, -d], { seg: 18 }); g.lathe('brassDark', [[0.015, 0], [0.026, 0.01], [0.026, 0.045], [0.015, 0.055]], [0, 1.1, -d], { seg: 20 });
    g.tube('brass', [[-0.11, 1.375, -d + 0.03], [-0.1, 1.31, -d + 0.01], [-0.05, 1.262, -d], [0, 1.25, -d], [0.05, 1.262, -d], [0.1, 1.31, -d + 0.01], [0.11, 1.375, -d + 0.03]], 0.0075, { smooth: 30, sides: 12 });
    for (const s of [-1, 1]) g.sphere('brass', 0.013, [s * 0.11, 1.378, -d + 0.031], 14); g.lathe('leatherRed', [[0.03, 0], [0.047, 0.004], [0.05, 0.014], [0.042, 0.024], [0, 0.02]], [0, 1.258, -d], { seg: 28, crease: 60 }); g.collider('cylinder', [0, 0.62, -d], [0.06, 1.24, 0.06]);
  }
  /** Hand wheel that turns an exhibit: drag it or use the mouse wheel. `turn` receives radians. Returns the wheel, whose rotation.y the caller may follow. */
  protected handWheel(at: [number, number, number], hint: L10n, turn: (r: number) => void, tilt = 0.5, r = 0.075): THREE.Group {
    const g = new THREE.Group(), k = this.kit(), w = new THREE.Group(); g.position.set(...at); g.rotation.x = tilt; this.root.add(g); g.add(w);
    k.torus('walnutGloss', r, 0.0085, [0, 0.035, 0], { seg: 48, sides: 12 }); k.lathe('brass', [[0.016, 0.022], [0.02, 0.03], [0.016, 0.044], [0, 0.047]], [0, 0, 0], { seg: 24 }); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; k.rod('brass', [0, 0.035, 0], [Math.cos(a) * r, 0.035, Math.sin(a) * r], 0.0045, 10); }
    k.lathe('ivory', [[0.006, 0.035], [0.011, 0.05], [0.0115, 0.066], [0.007, 0.074], [0, 0.075]], [r, 0, 0], { seg: 18 }); const b = k.build('wheel'); w.add(b);
    const f = this.kit(); f.lathe('brassDark', [[0.034, -0.02], [0.034, 0.004], [0.026, 0.012], [0.011, 0.016], [0.011, 0.03]], [0, 0, 0], { seg: 28 }); g.add(f.build('wheel-foot'));
    this.turnable(g, r + 0.03, hint, (d) => { w.rotation.y += d; turn(d); }); return w;
  }
  /** Call from `frame`. */
  protected hold(dt: number): void {
    const p = this.ctx.player, [x, z] = this.spot, w = this.w.set(x, 0, z).applyMatrix4(this.root.matrixWorld), d = this.l.copy(p.position).sub(w), flat = Math.hypot(d.x, d.z);
    this.onSpot = flat < 0.34 && Math.abs(d.y) < 0.3;
    if (!this.onSpot || p.fly || !p.enabled || p.velocity.lengthSq() > 0.02 || p.up.y < 0.999) return;
    const k = 1 - Math.exp(-5 * dt); p.position.x -= d.x * k; p.position.z -= d.z * k; if (Math.abs(d.y) < 0.2) p.position.y -= d.y * k;
  }
}

/** Mesh of flat polygons whose corners can be moved every frame. Colours are per polygon. */
export class FaceMesh {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private pos: THREE.BufferAttribute; private nor: THREE.BufferAttribute;
  constructor(readonly faces: Face[], material: THREE.Material, color?: (f: Face, i: number) => THREE.Color, uv?: (p: P3, f: Face) => [number, number]) {
    const n = faces.reduce((s, f) => s + f.p.length, 0), g = new THREE.BufferGeometry(), idx: number[] = [], col = new Float32Array(n * 3).fill(1), uvs = new Float32Array(n * 2); let v = 0;
    faces.forEach((f, i) => { const c = color?.(f, i); f.p.forEach((p, j) => { c?.toArray(col, (v + j) * 3); if (uv) uvs.set(uv(p, f), (v + j) * 2); }); for (let j = 1; j < f.p.length - 1; j++) idx.push(v, v + j, v + j + 1); v += f.p.length; });
    g.setAttribute('position', (this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3))); g.setAttribute('normal', (this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3))); g.setAttribute('tint', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
  }
  update(map: (p: P3, f: Face) => P3): void {
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array; let v = 0;
    for (const f of this.faces) { const q = f.p.map((p) => map(p, f)), n = normal(q); for (const p of q) { P.set(p, v); N.set(n, v); v += 3; } }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
  dispose(): void { this.mesh.geometry.dispose(); }
}

/** A finished model whose vertices can be pushed along lines of sight again and again. */
export class Warped {
  private parts: { p: THREE.BufferAttribute; n: THREE.BufferAttribute; p0: Float32Array; n0: Float32Array }[] = [];
  constructor(readonly group: THREE.Object3D) {
    group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.frustumCulled = false; const p = m.geometry.attributes.position as THREE.BufferAttribute, n = m.geometry.attributes.normal as THREE.BufferAttribute; this.parts.push({ p, n, p0: (p.array as Float32Array).slice(), n0: (n.array as Float32Array).slice() }); });
  }
  /** Collineation P -> E + (P - E) / (c + g.(P - E)); normals follow exactly. */
  pull(e: P3, g: P3, c: number): void {
    for (const { p, n, p0, n0 } of this.parts) {
      const P = p.array as Float32Array, M = n.array as Float32Array;
      for (let i = 0; i < p0.length; i += 3) {
        const x = p0[i] - e[0], y = p0[i + 1] - e[1], z = p0[i + 2] - e[2], k = 1 / (c + g[0] * x + g[1] * y + g[2] * z); P[i] = e[0] + x * k; P[i + 1] = e[1] + y * k; P[i + 2] = e[2] + z * k;
        // a plane m.d = h becomes (m - ...) : with d' = d / (c + g.d), m.d' = h (1 - g.d') / c, so the normal is m + (h / c) g
        const a = n0[i], b = n0[i + 1], q = n0[i + 2], h = (a * x + b * y + q * z) / c, u = a + h * g[0], v = b + h * g[1], w = q + h * g[2], l = Math.hypot(u, v, w) || 1; M[i] = u / l; M[i + 1] = v / l; M[i + 2] = w / l;
      }
      p.needsUpdate = n.needsUpdate = true;
    }
  }
}

/** Layer that plane mirrors of this hall see. */
const MIRROR = 5;
/**
 * A real plane mirror: the exhibit and the building are drawn once more from the mirrored eye. Other exhibits are left out.
 * `frame` has the mirror plane at z = 0 facing +z.
 */
export class PlaneMirror {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial>;
  private rt: THREE.RenderTarget; private cam = new THREE.PerspectiveCamera(); private map: N; private marked = false; private vp = new THREE.Matrix4(); private size = new THREE.Vector2();
  constructor(readonly frame: THREE.Object3D, w: number, h: number, private res = 0.75, tint = 0xf0f4f2, private root: THREE.Object3D = frame) {
    this.rt = new THREE.RenderTarget(512, 512, { type: THREE.HalfFloatType, samples: 4 }); const m = new THREE.MeshBasicNodeMaterial(), mat = (this.vpU = TSL.uniform(new THREE.Matrix4())), q = mat.mul(TSL.vec4(TSL.positionWorld, 1)), uv = q.xy.div(q.w).mul(0.5).add(0.5);
    this.map = TSL.texture(this.rt.texture, TSL.vec2(uv.x, uv.y.oneMinus())); const c = new THREE.Color(tint); m.colorNode = this.map.rgb.mul(TSL.vec3(c.r, c.g, c.b)).mul(0.94);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); this.mesh.name = 'plane-mirror'; frame.add(this.mesh); this.cam.matrixAutoUpdate = false; this.cam.matrixWorldAutoUpdate = false;
  }
  private vpU: N;
  /** Draws the reflection; call from `frame` when the visitor is near. */
  render(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (!this.marked) { this.marked = true; this.root.traverse((o) => o.layers.enable(MIRROR)); this.mesh.layers.disable(MIRROR); }
    this.frame.updateWorldMatrix(true, false); const M = this.frame.matrixWorld, n = new THREE.Vector3(0, 0, 1).transformDirection(M), o = new THREE.Vector3().setFromMatrixPosition(M), eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), d = eye.clone().sub(o).dot(n);
    if (d < 0.02) return;
    // mirrored eye looking straight through the glass: the frustum is fitted to the mirror itself, so every pixel counts
    const c = this.cam, e = eye.clone().addScaledVector(n, -2 * d), L0 = e.clone().applyMatrix4(new THREE.Matrix4().copy(M).invert()), { width: w, height: h } = this.mesh.geometry.parameters, near = -L0.z;
    c.coordinateSystem = camera.coordinateSystem; (c as any)._reversedDepth = (camera as any)._reversedDepth; c.layers.set(0); c.layers.enable(MIRROR); c.near = near; c.far = 80;
    const basis = new THREE.Matrix4().makeRotationY(Math.PI); c.matrixWorld.copy(M).setPosition(0, 0, 0).multiply(basis).setPosition(e); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    // in the mirrored camera x runs against the frame x
    c.projectionMatrix.makePerspective(-(w / 2 - L0.x), w / 2 + L0.x, h / 2 - L0.y, -h / 2 - L0.y, near, c.far, c.coordinateSystem, (c as any)._reversedDepth); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.vpU.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    renderer.getDrawingBufferSize(this.size); const px = Math.min(1400, Math.max(128, (this.res * this.size.y * h) / (2 * Math.max(0.4, d) * Math.tan((camera.fov * Math.PI) / 360)))), H = Math.round(px / 32) * 32, W = Math.round((H * w) / h / 32) * 32; if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H);
    const r = renderer, t = r.getRenderTarget(), mrt = r.getMRT(), auto = r.autoClear; r.setMRT(null); r.autoClear = true; this.mesh.visible = false; if (viewReady(r, scene, c, this.rt)) { r.setRenderTarget(this.rt); r.render(scene, c); } r.setRenderTarget(t); r.setMRT(mrt); r.autoClear = auto; this.mesh.visible = true;
  }
  dispose(): void { this.rt.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** Own studio light for painted things that must look the same by day and night: `n` and `l` are unit nodes in any common space. */
export const lambert = (albedo: N, n: N, l: N, ambient = 0.35, power = 0.9): N => albedo.mul(TSL.dot(n, l).max(0).mul(1 - ambient).add(ambient)).mul(power).mul(GLOW);
export const v3 = (p: P3): V3 => [p[0], p[1], p[2]];
