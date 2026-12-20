/**
 * Instanced building blocks for moving things: glowing lines and trails, lit
 * rods, balls and arrows. Each class is one draw call for thousands of parts.
 * All coordinates are local to the object the mesh is attached to.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';
import { GLOW } from '../rendering/adapt';

const { attribute, uniform, vec2, vec3, vec4, float, mix, normalize, cross, select, smoothstep, varying, transformNormalToView, positionLocal, normalLocal, abs, length, max, exp, cameraProjectionMatrix, modelViewMatrix, viewportSize, color } = TSL;
const dyn = (n: number, size: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };

export interface LineLook {
  /** Width in metres. */
  width?: number;
  /** Lines never get thinner than this many pixels; they fade instead. */
  minPx?: number;
  /** Additive light (default) or opaque paint. */
  additive?: boolean;
  bright?: number;
  /** Shader colour override: receives instance colour (vec3), age 0..1 (trails) or parameter along the line, and the `w` value stored with the point. */
  color?: (c: N, age: N, w: N) => N;
}

/** Camera-facing segments a-b; base of Lines and Trails. */
class SegmentMesh {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshBasicNodeMaterial>;
  readonly width = uniform(0.006);
  readonly bright = uniform(1);
  protected a: THREE.InstancedBufferAttribute; protected b: THREE.InstancedBufferAttribute; protected c: THREE.InstancedBufferAttribute;
  constructor(readonly capacity: number, look: LineLook, ageOf: (w: N) => N) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('sA', (this.a = dyn(capacity, 4))); g.setAttribute('sB', (this.b = dyn(capacity, 4))); g.setAttribute('sC', (this.c = dyn(capacity, 3))); this.c.array.fill(1); g.instanceCount = 0;
    this.width.value = look.width ?? 0.006; this.bright.value = look.bright ?? 1;
    const add = look.additive !== false, m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: !add, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide });
    const A = attribute('sA', 'vec4'), B = attribute('sB', 'vec4'), va = modelViewMatrix.mul(vec4(A.xyz, 1)).xyz.toVar(), vb = modelViewMatrix.mul(vec4(B.xyz, 1)).xyz.toVar(), t = positionLocal.x, s = positionLocal.y;
    const near = float(-0.02), k = va.z.sub(near).div(va.z.sub(vb.z)), clip = mix(va, vb, k);
    const pa = select(va.z.greaterThan(near).and(vb.z.lessThan(near)), clip, va).toVar(), pb = select(vb.z.greaterThan(near).and(va.z.lessThan(near)), clip, vb).toVar();
    const d = pb.xy.div(pb.z.negate().max(0.02)).sub(pa.xy.div(pa.z.negate().max(0.02))).toVar(), dir = d.div(max(length(d), 1e-7)), side = vec2(dir.y.negate(), dir.x);
    const p = mix(pa, pb, t).toVar(), px = p.z.negate().mul(2).div(cameraProjectionMatrix.element(1).y.mul(viewportSize.y)).toVar();
    const want = this.width.mul(add ? 1.6 : 1), w = max(want, px.mul(look.minPx ?? 1.6)).toVar();
    m.vertexNode = cameraProjectionMatrix.mul(vec4(p.add(vec3(side.mul(w).mul(0.5).mul(s), 0)), 1));
    const wv = varying(mix(A.w, B.w, t)), v = varying(s), thin = varying(want.div(w)), age = ageOf(wv), base = varying(attribute('sC', 'vec3'));
    const c = look.color ? look.color(base, age, wv) : base, prof = add ? exp(v.mul(v).mul(-5)).mul(1.25) : float(1);
    const fade = this.lineFade(age);
    if (add) { m.colorNode = c.mul(prof).mul(thin).mul(fade).mul(this.bright).mul(GLOW).mul(1.6); } else { m.colorNode = c.mul(this.bright); m.opacityNode = thin.mul(fade).mul(smoothstep(1, 0.75, abs(v))); }
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = add ? 7 : 3; this.mesh.name = 'lines';
  }
  protected lineFade(_age: N): N { return float(1); }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** Polylines rebuilt on the CPU. Call `begin()`, then `move`/`to` or `poly`, then `end()`. */
export class Lines extends SegmentMesh {
  private n = 0; private cur = [0, 0, 0, 0]; private col = [1, 1, 1];
  constructor(capacity: number, look: LineLook = {}) { super(capacity, look, (w) => w); }
  begin(): this { this.n = 0; return this; }
  color(c: THREE.Color | number, k = 1): this { const q = typeof c === 'number' ? new THREE.Color(c) : c; this.col = [q.r * k, q.g * k, q.b * k]; return this; }
  /** `w` is any value handed to the colour function. */
  move(x: number, y: number, z: number, w = 0): this { this.cur = [x, y, z, w]; return this; }
  to(x: number, y: number, z: number, w = 0): this {
    if (this.n < this.capacity) { const i = this.n++ * 4, j = (this.n - 1) * 3; (this.a.array as Float32Array).set(this.cur, i); const b = this.b.array as Float32Array; b[i] = x; b[i + 1] = y; b[i + 2] = z; b[i + 3] = w; (this.c.array as Float32Array).set(this.col, j); }
    this.cur = [x, y, z, w]; return this;
  }
  poly(pts: ArrayLike<number>[], closed = false): this { pts.forEach((p, i) => (i ? this.to(p[0], p[1], p[2], p[3] ?? i / (pts.length - 1)) : this.move(p[0], p[1], p[2], p[3] ?? 0))); if (closed && pts.length) this.to(pts[0][0], pts[0][1], pts[0][2], pts[0][3] ?? 1); return this; }
  end(): void { this.mesh.geometry.instanceCount = this.n; for (const x of [this.a, this.b, this.c]) { x.clearUpdateRanges(); x.addUpdateRange(0, this.n * x.itemSize); x.needsUpdate = true; } this.mesh.visible = this.n > 0; }
}

/** `count` glowing trails of `len` points each, written one point at a time and faded by age in the shader. */
export class Trails extends SegmentMesh {
  declare private now: N; declare private life: N;
  private head: Int32Array; private used: Int32Array; private last: Float32Array; private dirty = false;
  constructor(readonly count: number, readonly len: number, look: LineLook & { life?: number } = {}) {
    const now = uniform(0), life = uniform(look.life ?? 6);
    super(count * len, look, (w) => now.sub(w).div(life).clamp(0, 1));
    this.now = now; this.life = life;
    this.head = new Int32Array(count); this.used = new Int32Array(count); this.last = new Float32Array(count * 4).fill(NaN);
    (this.a.array as Float32Array).fill(0); for (let i = 3; i < count * len * 4; i += 4) (this.a.array as Float32Array)[i] = (this.b.array as Float32Array)[i] = -1e6;
    this.mesh.geometry.instanceCount = count * len;
  }
  protected override lineFade(age: N): N { return float(1).sub(age).pow(1.5); }
  setLife(s: number): void { this.life.value = s; }
  /** Colour of trail i. */
  paint(i: number, c: THREE.Color | number): void { const q = typeof c === 'number' ? new THREE.Color(c) : c; for (let k = 0; k < this.len; k++) q.toArray(this.c.array as Float32Array, (i * this.len + k) * 3); this.c.needsUpdate = true; }
  /** Appends a point to trail i at simulated time `t`. Pass NaN as x to lift the pen. */
  push(i: number, x: number, y: number, z: number, t: number): void {
    const L = this.last, o = i * 4;
    if (Number.isNaN(x)) { L[o] = NaN; return; }
    if (!Number.isNaN(L[o])) {
      const k = (i * this.len + this.head[i]) * 4, A = this.a.array as Float32Array, B = this.b.array as Float32Array;
      A[k] = L[o]; A[k + 1] = L[o + 1]; A[k + 2] = L[o + 2]; A[k + 3] = L[o + 3]; B[k] = x; B[k + 1] = y; B[k + 2] = z; B[k + 3] = t;
      this.head[i] = (this.head[i] + 1) % this.len; this.dirty = true;
      for (const b of [this.a, this.b]) b.addUpdateRange(k, 4);
    }
    L[o] = x; L[o + 1] = y; L[o + 2] = z; L[o + 3] = t;
  }
  /** Call once per frame after pushing. */
  flush(t: number): void {
    this.now.value = t; if (!this.dirty) return; this.dirty = false;
    for (const b of [this.a, this.b]) { if (b.updateRanges.length > 64) b.clearUpdateRanges(); b.needsUpdate = true; }
  }
  clear(i = -1): void {
    const from = i < 0 ? 0 : i, to = i < 0 ? this.count : i + 1; this.last.fill(NaN, from * 4, to * 4); this.head.fill(0, from, to);
    for (let k = from * this.len; k < to * this.len; k++) (this.a.array as Float32Array)[k * 4 + 3] = (this.b.array as Float32Array)[k * 4 + 3] = -1e6;
    for (const b of [this.a, this.b]) { b.clearUpdateRanges(); b.needsUpdate = true; }
  }
}

export interface SolidLook { metal?: number; rough?: number; emissive?: number; material?: THREE.MeshStandardNodeMaterial; detail?: number; shadow?: boolean }
const solid = (look: SolidLook, c: N): THREE.MeshStandardNodeMaterial => {
  const m = look.material ?? new THREE.MeshStandardNodeMaterial(); m.colorNode = c; m.metalnessNode = float(look.metal ?? 0.1); m.roughnessNode = float(look.rough ?? 0.32);
  if (look.emissive) m.emissiveNode = c.mul(look.emissive).mul(GLOW); return m;
};
abstract class Instances {
  mesh!: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardNodeMaterial>;
  protected attrs: THREE.InstancedBufferAttribute[] = [];
  constructor(readonly capacity: number) {}
  protected make(src: THREE.BufferGeometry, names: [string, number][], look: SolidLook, shape: (p: N, n: N) => { p: N; n: N; c: N }): void {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal); if (src.index) g.setIndex(src.index);
    for (const [n, s] of names) { const a = dyn(this.capacity, s); g.setAttribute(n, a); this.attrs.push(a); if (n.endsWith('C')) (a.array as Float32Array).fill(1); } g.instanceCount = 0;
    const { p, n, c } = shape(positionLocal, normalLocal), m = solid(look, c); m.positionNode = p; m.normalNode = normalize(varying(transformNormalToView(n)));
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.castShadow = look.shadow !== false; this.mesh.receiveShadow = true;
  }
  get count(): number { return this.mesh.geometry.instanceCount; }
  set count(n: number) { this.mesh.geometry.instanceCount = Math.min(n, this.capacity); this.mesh.visible = n > 0; }
  /** Uploads after a batch of `set` calls. */
  flush(): void { for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, this.count) * a.itemSize); a.needsUpdate = true; } }
  color(i: number, c: THREE.Color | number): void { const q = typeof c === 'number' ? new THREE.Color(c) : c; q.toArray(this.attrs[this.attrs.length - 1].array as Float32Array, i * 3); }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
const frameOf = (d: N): [N, N, N] => { const t = normalize(d.add(vec3(1e-7, 1e-7, 0))).toVar(), r = select(abs(t.y).lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0)), u = normalize(cross(t, r)).toVar(); return [u, cross(t, u), t]; };
/** Lit cylinders between two points; radius may differ at the ends. */
export class Rods extends Instances {
  constructor(capacity: number, look: SolidLook = {}) {
    super(capacity); const s = new THREE.CylinderGeometry(1, 1, 1, look.detail ?? 10, 1, false);
    this.make(s, [['rA', 4], ['rB', 4], ['rC', 3]], look, (p, n) => { const A = attribute('rA', 'vec4'), B = attribute('rB', 'vec4'), [u, v, t] = frameOf(B.xyz.sub(A.xyz)), k = p.y.add(0.5), r = mix(A.w, B.w, k); return { p: mix(A.xyz, B.xyz, k).add(u.mul(p.x.mul(r))).add(v.mul(p.z.mul(r))), n: u.mul(n.x).add(v.mul(n.z)).add(t.mul(n.y)), c: varying(attribute('rC', 'vec3')) }; });
    this.mesh.name = 'rods';
  }
  set(i: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, r2 = r): void { const A = this.attrs[0].array as Float32Array, B = this.attrs[1].array as Float32Array, k = i * 4; A[k] = ax; A[k + 1] = ay; A[k + 2] = az; A[k + 3] = r; B[k] = bx; B[k + 1] = by; B[k + 2] = bz; B[k + 3] = r2; }
}
/** Lit spheres. */
export class Balls extends Instances {
  constructor(capacity: number, look: SolidLook = {}) {
    super(capacity); const d = look.detail ?? 16, s = new THREE.SphereGeometry(1, d, Math.round(d * 0.7));
    this.make(s, [['bP', 4], ['bC', 3]], look, (p, n) => { const P = attribute('bP', 'vec4'); return { p: P.xyz.add(p.mul(P.w)), n, c: varying(attribute('bC', 'vec3')) }; }); this.mesh.name = 'balls';
  }
  set(i: number, x: number, y: number, z: number, r: number): void { const A = this.attrs[0].array as Float32Array, k = i * 4; A[k] = x; A[k + 1] = y; A[k + 2] = z; A[k + 3] = r; }
}
/** Lit arrows for vector fields: origin, vector, shaft radius. */
export class Arrows extends Instances {
  constructor(capacity: number, look: SolidLook = {}) {
    super(capacity); const head = 0.34, s = new THREE.LatheGeometry([[0, 0], [1, 0], [1, 1 - head], [2.6, 1 - head], [0, 1]].map((q) => new THREE.Vector2(...q)), look.detail ?? 10).toNonIndexed(); s.computeVertexNormals();
    this.make(s, [['vP', 4], ['vD', 3], ['vC', 3]], look, (p, n) => { const P = attribute('vP', 'vec4'), D = attribute('vD', 'vec3'), [u, v, t] = frameOf(D); return { p: P.xyz.add(D.mul(p.y)).add(u.mul(p.x.mul(P.w))).add(v.mul(p.z.mul(P.w))), n: u.mul(n.x).add(v.mul(n.z)).add(t.mul(n.y)), c: varying(attribute('vC', 'vec3')) }; }); this.mesh.name = 'arrows';
  }
  set(i: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, r: number): void { const A = this.attrs[0].array as Float32Array, D = this.attrs[1].array as Float32Array; A.set([x, y, z, r], i * 4); D[i * 3] = dx; D[i * 3 + 1] = dy; D[i * 3 + 2] = dz; }
}

/** Soft glowing dots facing the camera. */
export class Sparks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshBasicNodeMaterial>;
  readonly size = uniform(1); readonly bright = uniform(1);
  private p: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute;
  constructor(readonly capacity: number, look: { additive?: boolean; minPx?: number } = {}) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('pP', (this.p = dyn(capacity, 4))); g.setAttribute('pC', (this.c = dyn(capacity, 3))); (this.c.array as Float32Array).fill(1); g.instanceCount = 0;
    const add = look.additive !== false, m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    const P = attribute('pP', 'vec4'), v = modelViewMatrix.mul(vec4(P.xyz, 1)).toVar(), px = v.z.negate().mul(2).div(cameraProjectionMatrix.element(1).y.mul(viewportSize.y)), want = P.w.mul(this.size), r = max(want, px.mul(look.minPx ?? 1)).toVar();
    m.vertexNode = cameraProjectionMatrix.mul(v.add(vec4(positionLocal.xy.mul(r), 0, 0))); const q = varying(positionLocal.xy), d = length(q), k = varying(want.div(r)).pow(2);
    m.colorNode = varying(attribute('pC', 'vec3')).mul(this.bright).mul(add ? GLOW : float(1)); m.opacityNode = smoothstep(1, 0, d).pow(1.6).mul(k);
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.name = 'sparks';
  }
  get count(): number { return this.mesh.geometry.instanceCount; } set count(n: number) { this.mesh.geometry.instanceCount = Math.min(n, this.capacity); this.mesh.visible = n > 0; }
  set(i: number, x: number, y: number, z: number, r: number): void { const A = this.p.array as Float32Array, k = i * 4; A[k] = x; A[k + 1] = y; A[k + 2] = z; A[k + 3] = r; }
  color(i: number, c: THREE.Color, k = 1): void { const A = this.c.array as Float32Array; A[i * 3] = c.r * k; A[i * 3 + 1] = c.g * k; A[i * 3 + 2] = c.b * k; }
  flush(colors = true): void { for (const a of colors ? [this.p, this.c] : [this.p]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, this.count) * a.itemSize); a.needsUpdate = true; } }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
void color;
