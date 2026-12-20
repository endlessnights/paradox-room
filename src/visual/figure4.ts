/**
 * GPU drawing of four-dimensional figures. Vertices stay 4D all the way to the
 * vertex shader: it rotates them, projects them along w and builds solid
 * rods whose thickness follows the same perspective.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';
import { GLOW } from '../rendering/adapt';
import { identity4, type M4, type V4 } from '../science/math4';
import { matchEdges, type Figure4, type Polytope } from '../science/polytopes';

const { attribute, uniform, vec2, vec3, vec4, float, mix, normalize, length, cross, select, smoothstep, varying, transformNormalToView, sqrt, color, positionLocal, abs, sin, cos, dot, normalView, positionViewDirection, positionView, dFdx, dFdy, time, hash, instanceIndex, uv, max, cameraProjectionMatrix, modelViewMatrix } = TSL;

/** Uploads only the first `n` items. */
const send = (a: THREE.BufferAttribute, n: number): void => { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, n) * a.itemSize); a.needsUpdate = true; };

/** The 4D "camera" shared by all parts of one sculpture. */
export class View4 {
  readonly matrix: M4 = identity4();
  readonly rot = uniform(new THREE.Matrix4());
  /** Distance of the 4D eye; large values are orthographic. */
  readonly eye = uniform(2.2);
  /** Blend to a parallel projection. */
  readonly ortho = uniform(0);
  /** 0 = straight edges, 1 = arcs on the 3-sphere. */
  readonly round = uniform(0);
  readonly scale = uniform(1);
  /** Projected radius (before scale) where things dissolve. */
  readonly limit = uniform(1.6);
  readonly morph = uniform(0);
  readonly near = uniform(new THREE.Color(0xff8a2a));
  readonly mid = uniform(new THREE.Color(0xffdcae));
  readonly far = uniform(new THREE.Color(0x1f6dff));
  /** 0 = colour by depth in w, 1 = colour by direction in 4D. */
  readonly scheme = uniform(0);
  sync(): void { (this.rot.value as THREE.Matrix4).fromArray(this.matrix as unknown as number[]); }

  /** (xyz projected, w). */
  project(p4: N): N {
    const r = this.rot.mul(p4).toVar();
    const k = mix(sqrt(max(this.eye.mul(this.eye).sub(1), 0.02)).div(max(this.eye.sub(r.w), 0.04)), float(1), this.ortho);
    return vec4(r.xyz.mul(k), r.w);
  }
  /** Perspective magnification at w. */
  magnify(w: N): N { return mix(sqrt(max(this.eye.mul(this.eye).sub(1), 0.02)).div(max(this.eye.sub(w), 0.04)), float(1), this.ortho); }
  fade(p: N): N { return smoothstep(this.limit, this.limit.mul(0.72), length(p)); }
  tint(w: N, dir: N): N {
    const d = w.clamp(-1, 1), depth = mix(mix(this.mid, this.far, smoothstep(0, -0.85, d)), this.near, smoothstep(0, 0.85, d));
    const rainbow = dir.xyz.mul(0.5).add(0.5).mul(vec3(1, 0.85, 1.1)).pow(1.6).add(0.06);
    return mix(depth, rainbow, this.scheme);
  }
}
const inst = (a: Float32Array, n: number) => { const b = new THREE.InstancedBufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); return b; };

export interface RodLook { metal?: number; rough?: number; emissive?: number; sides?: number; segments?: number }
/** Edges of a figure as solid rods, able to fly into the edges of another figure. */
export class Edges4 {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardNodeMaterial>;
  readonly thickness = uniform(0.02);
  readonly glow = uniform(1);
  private a: THREE.InstancedBufferAttribute[];
  constructor(readonly view: View4, readonly capacity: number, look: RodLook = {}) {
    const sides = look.sides ?? 8, segs = look.segments ?? 8, g = new THREE.InstancedBufferGeometry(), pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= segs; j++) for (let i = 0; i < sides; i++) pos.push(Math.cos((i / sides) * Math.PI * 2), Math.sin((i / sides) * Math.PI * 2), j / segs);
    for (let j = 0; j < segs; j++) for (let i = 0; i < sides; i++) { const p = j * sides + i, q = j * sides + ((i + 1) % sides); idx.push(p, q, p + sides, q, q + sides, p + sides); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.a = ['a0', 'a1', 'b0', 'b1'].map((n) => { const b = inst(new Float32Array(capacity * 4), 4); g.setAttribute(n, b); return b; });
    g.instanceCount = 0;
    const m = new THREE.MeshStandardNodeMaterial(), V = view;
    const e0 = mix(attribute('a0', 'vec4'), attribute('b0', 'vec4'), V.morph).toVar(), e1 = mix(attribute('a1', 'vec4'), attribute('b1', 'vec4'), V.morph).toVar(), l0 = length(e0), l1 = length(e1);
    const at = (t: N): N => { const l = mix(e0, e1, t), n = normalize(l.add(vec4(1e-6, 0, 0, 0))).mul(mix(l0, l1, t)); return V.project(mix(l, n, V.round)); };
    const t = positionLocal.z, p = at(t).toVar(), q = at(t.add(0.04)).toVar(), m0 = at(float(0.45)), m1 = at(float(0.55));
    const tan = normalize(q.xyz.sub(p.xyz).add(vec3(1e-7, 0, 0))), mid = normalize(m1.xyz.sub(m0.xyz).add(vec3(1e-7, 0, 0)));
    const ref = select(abs(mid.y).lessThan(0.8), vec3(0, 1, 0), vec3(1, 0, 0)), n1 = normalize(cross(tan, ref)), n2 = cross(tan, n1);
    const nrm = n1.mul(positionLocal.x).add(n2.mul(positionLocal.y)).toVar();
    const rad = this.thickness.mul(V.magnify(p.w)).mul(V.fade(p.xyz));
    m.positionNode = p.xyz.mul(V.scale).add(nrm.mul(rad));
    m.normalNode = normalize(varying(transformNormalToView(nrm)));
    const w = varying(p.w), dir = varying(normalize(e0.add(e1).add(vec4(1e-5)))), c = V.tint(w, V.rot.mul(dir));
    m.colorNode = c.mul(0.42); m.metalnessNode = float(look.metal ?? 0.6); m.roughnessNode = float(look.rough ?? 0.26);
    m.emissiveNode = c.pow(2.1).mul(this.glow).mul(GLOW).mul(look.emissive ?? 1);
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.name = 'edges4';
  }
  /** Shows a figure at once. */
  show(f: Figure4): void {
    f.edges.slice(0, this.capacity).forEach(([i, j], k) => { this.a[0].array.set(f.points[i], k * 4); this.a[1].array.set(f.points[j], k * 4); this.a[2].array.set(f.points[i], k * 4); this.a[3].array.set(f.points[j], k * 4); });
    this.flush(Math.min(this.capacity, f.edges.length));
  }
  /** Prepares a flight from A to B; drive it with `view.morph`. */
  transition(A: Figure4, B: Figure4): void {
    const M = matchEdges(A, B).slice(0, this.capacity);
    M.forEach((e, k) => { this.a[0].array.set(e.a0, k * 4); this.a[1].array.set(e.a1, k * 4); this.a[2].array.set(e.b0, k * 4); this.a[3].array.set(e.b1, k * 4); });
    this.flush(M.length);
  }
  /** Segments given directly in 4D (used for moving curves and knots). */
  set(points: V4[], edges: [number, number][]): void { this.show({ points, edges, spherical: false, showVertices: false }); }
  private flush(n: number): void { this.mesh.geometry.instanceCount = n; for (const b of this.a) send(b, n); this.mesh.visible = n > 0; }
}

/** Vertices as polished balls. */
export class Verts4 {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardNodeMaterial>;
  readonly size = uniform(0.05);
  readonly glow = uniform(1);
  private a: THREE.InstancedBufferAttribute[];
  constructor(readonly view: View4, readonly capacity: number, detail = 12) {
    const s = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.7)), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', s.attributes.position); g.setIndex(s.index); g.instanceCount = 0;
    this.a = ['a0', 'b0'].map((n) => { const b = inst(new Float32Array(capacity * 4), 4); g.setAttribute(n, b); return b; });
    const sz = inst(new Float32Array(capacity * 2).fill(1), 2); g.setAttribute('aS', sz); this.a.push(sz);
    const m = new THREE.MeshStandardNodeMaterial(), V = view, p4 = mix(attribute('a0', 'vec4'), attribute('b0', 'vec4'), V.morph).toVar(), p = V.project(p4).toVar(), k = attribute('aS', 'vec2');
    m.positionNode = p.xyz.mul(V.scale).add(positionLocal.mul(this.size.mul(mix(k.x, k.y, V.morph)).mul(V.magnify(p.w)).mul(V.fade(p.xyz))));
    m.normalNode = normalize(varying(transformNormalToView(positionLocal)));
    const c = V.tint(varying(p.w), V.rot.mul(varying(normalize(p4.add(vec4(1e-5))))));
    m.colorNode = mix(c, vec3(1), 0.4); m.metalnessNode = float(0.9); m.roughnessNode = float(0.12); m.emissiveNode = c.mul(this.glow).mul(GLOW).mul(0.4);
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.name = 'verts4';
  }
  show(f: Figure4): void { const P = f.showVertices ? f.points : []; P.slice(0, this.capacity).forEach((p, i) => { this.a[0].array.set(p, i * 4); this.a[1].array.set(p, i * 4); this.a[2].array.set([1, 1], i * 2); }); this.flush(Math.min(P.length, this.capacity)); }
  transition(A: Figure4, B: Figure4): void {
    const P = A.showVertices ? A.points : [], Q = B.showVertices ? B.points : [], n = Math.min(this.capacity, Math.max(P.length, Q.length));
    const near = (p: V4, S: V4[]) => { let b = S[0], d = Infinity; for (const q of S) { const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 + (p[3] - q[3]) ** 2; if (e < d) { d = e; b = q; } } return b; };
    const big = P.length >= Q.length ? P : Q, small = big === P ? Q : P, used = new Map<number, V4>();
    small.forEach((q) => { let b = -1, d = Infinity; big.forEach((p, i) => { if (used.has(i)) return; const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 + (p[3] - q[3]) ** 2; if (e < d) { d = e; b = i; } }); used.set(b, q); });
    for (let i = 0; i < n; i++) { const p = big[i], q = small.length ? used.get(i) ?? near(p, small) : p, a = big === P ? p : q, b = big === P ? q : p; this.a[0].array.set(a, i * 4); this.a[1].array.set(b, i * 4); this.a[2].array.set([P.length ? 1 : 0, Q.length ? 1 : 0], i * 2); }
    this.flush(n);
  }
  private flush(n: number): void { this.mesh.geometry.instanceCount = n; for (const b of this.a) send(b, n); this.mesh.visible = n > 0; }
}

/** Two-dimensional faces as faint soap-like films. */
export class Faces4 {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>;
  readonly opacity = uniform(0.25);
  constructor(readonly view: View4) {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), V = view;
    const p = V.project(attribute('p4', 'vec4')).toVar(); m.positionNode = p.xyz.mul(V.scale);
    const w = varying(p.w), n = normalize(cross(dFdx(positionView), dFdy(positionView))), f = float(1).sub(abs(dot(n, positionViewDirection))).toVar();
    const film = vec3(0.5).add(vec3(0.5).mul(cos(vec3(0, 2.1, 4.2).add(f.mul(5)).add(w.mul(3)))));
    m.colorNode = mix(V.tint(w, vec4(n, 0)), film, 0.4).mul(f.pow(1.6).mul(0.9).add(0.12)).mul(this.opacity).mul(varying(V.fade(p.xyz))).mul(GLOW);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'faces4';
  }
  show(p: Polytope | null): void {
    this.mesh.visible = !!p; this.mesh.geometry.dispose(); const g = new THREE.BufferGeometry(), a: number[] = [], z: number[] = [];
    if (p) for (const f of p.faces) for (let i = 1; i + 1 < f.length; i++) for (const k of [f[0], f[i], f[i + 1]]) { a.push(...p.vertices[k]); z.push(0, 0, 0); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(z, 3)); g.setAttribute('p4', new THREE.Float32BufferAttribute(a, 4)); this.mesh.geometry = g;
  }
}

/** Dust drifting along the Hopf circles of the 3-sphere. */
export class Dust4 {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshBasicNodeMaterial>;
  readonly clock = uniform(0);
  readonly bright = uniform(1);
  constructor(readonly view: View4, n = 2600, size = 0.012) {
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.setIndex(q.index); g.instanceCount = n;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), V = view, i = instanceIndex;
    const a = hash(i).mul(6.2831), b = hash(i.add(7919)).mul(6.2831), s = hash(i.add(104729)), c0 = sqrt(s), c1 = sqrt(float(1).sub(s)), ph = this.clock.mul(hash(i.add(33)).mul(0.5).add(0.35));
    const p = V.project(vec4(cos(a.add(ph)).mul(c0), sin(a.add(ph)).mul(c0), cos(b.add(ph)).mul(c1), sin(b.add(ph)).mul(c1)).mul(hash(i.add(51)).mul(0.25).add(0.97))).toVar();
    const mv = modelViewMatrix.mul(vec4(p.xyz.mul(V.scale), 1)), off = positionLocal.xy.mul(size).mul(V.magnify(p.w).clamp(0.4, 2.5)).mul(V.fade(p.xyz));
    m.vertexNode = cameraProjectionMatrix.mul(mv.add(vec4(off, 0, 0)));
    const d = length(uv().sub(0.5)).mul(2), tw = sin(time.mul(2).add(a.mul(9))).mul(0.4).add(0.6);
    m.colorNode = V.tint(varying(p.w), vec4(0)).mul(varying(tw)).mul(this.bright).mul(GLOW).mul(3); m.opacityNode = smoothstep(1, 0, d).pow(2);
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.name = 'dust4';
  }
}

/** The solid three-dimensional section of a 4-polytope. */
export class Section4 {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>;
  readonly rim: THREE.LineSegments;
  readonly glow = uniform(0.35);
  private pos: Float32Array; private nor: Float32Array; private col: Float32Array; private line: Float32Array;
  constructor(maxTris = 3000) {
    const g = new THREE.BufferGeometry(); this.pos = new Float32Array(maxTris * 9); this.nor = new Float32Array(maxTris * 9); this.col = new Float32Array(maxTris * 9); this.line = new Float32Array(maxTris * 12);
    for (const [n, a] of [['position', this.pos], ['normal', this.nor], ['color', this.col]] as const) g.setAttribute(n, new THREE.BufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.14, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.04, iridescence: 1, iridescenceIOR: 1.5, transparent: true, side: THREE.DoubleSide });
    (m as any).iridescenceThicknessMinimum = 180; (m as any).iridescenceThicknessMaximum = 620;
    const c = attribute('color', 'vec3'), f = float(1).sub(abs(dot(normalView, positionViewDirection)));
    m.colorNode = c.mul(0.5); m.emissiveNode = c.pow(1.4).mul(this.glow).mul(GLOW).mul(f.mul(0.8).add(0.5)); m.opacityNode = f.pow(2).mul(0.4).add(0.6);
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.name = 'section4';
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(this.line, 3).setUsage(THREE.DynamicDrawUsage));
    const lm = new THREE.LineBasicNodeMaterial(); lm.colorNode = color(0xfff0d0).mul(GLOW).mul(1.7); this.rim = new THREE.LineSegments(lg, lm); this.rim.frustumCulled = false; this.rim.name = 'section4-rim';
  }
  update(faces: { cell: number; points: [number, number, number][] }[], scale: number, hue: (cell: number) => THREE.Color): void {
    let t = 0, l = 0; const max = this.pos.length / 9, A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3();
    for (const f of faces) {
      const P = f.points; A.set(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]); B.set(P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]); N.crossVectors(A, B).normalize();
      const c = hue(f.cell);
      for (let i = 1; i + 1 < P.length && t < max; i++, t++) [P[0], P[i], P[i + 1]].forEach((q, k) => { const o = t * 9 + k * 3; for (let x = 0; x < 3; x++) this.pos[o + x] = q[x] * scale; N.toArray(this.nor, o); c.toArray(this.col, o); });
      for (let i = 0; i < P.length && l + 6 <= this.line.length; i++) { const q = P[(i + 1) % P.length]; for (let x = 0; x < 3; x++) { this.line[l + x] = P[i][x] * scale * 1.001; this.line[l + 3 + x] = q[x] * scale * 1.001; } l += 6; }
    }
    const g = this.mesh.geometry; g.setDrawRange(0, t * 3); for (const n of ['position', 'normal', 'color']) send(g.attributes[n] as THREE.BufferAttribute, t * 3);
    this.rim.geometry.setDrawRange(0, l / 3); send(this.rim.geometry.attributes.position as THREE.BufferAttribute, l / 3); this.mesh.visible = this.rim.visible = t > 0;
  }
}
void vec2;
