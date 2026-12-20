/** A tube along a moving curve: ropes, cords, vines. Rebuilt on the CPU every time `update` is called. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';

const { attribute, uniform, varying, transformNormalToView, normalLocal, normalize, cross, sin, cos, float, mix, vec3, abs, smoothstep } = TSL;
export interface TubeLook {
  color?: number; accent?: number; rough?: number; metal?: number;
  /** Strands of a twisted rope; 0 = smooth. */
  strands?: number;
  /** Colour from (metres along the curve, angle 0..2π, fraction 0..1, base colour). */
  paint?: (s: N, a: N, f: N, base: N) => N;
  clearcoat?: number; emissive?: (s: N, a: N, f: N) => N;
}
export class LiveTube {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>;
  readonly color = uniform(new THREE.Color()); readonly accent = uniform(new THREE.Color());
  private p: THREE.BufferAttribute; private n: THREE.BufferAttribute; private t: THREE.BufferAttribute; private q: THREE.BufferAttribute; private c: Float64Array;
  constructor(readonly rings: number, readonly sides: number, look: TubeLook = {}) {
    const g = new THREE.BufferGeometry(), m = (rings + 1) * (sides + 1), dyn = (k: number) => new THREE.BufferAttribute(new Float32Array(m * k), k).setUsage(THREE.DynamicDrawUsage), idx = new Uint32Array(rings * sides * 6); let k = 0;
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { const a = i * (sides + 1) + j, b = a + sides + 1; idx.set([a, b, b + 1, a, b + 1, a + 1], k); k += 6; }
    g.setAttribute('position', (this.p = dyn(3))); g.setAttribute('normal', (this.n = dyn(3))); g.setAttribute('tA', (this.t = dyn(3))); g.setAttribute('tQ', (this.q = dyn(3))); g.setIndex(new THREE.BufferAttribute(idx, 1)); this.c = new Float64Array((rings + 1) * 3);
    (this.color.value as THREE.Color).set(look.color ?? 0x8a1f1c); (this.accent.value as THREE.Color).set(look.accent ?? 0xc9a04a);
    const mat = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }), Q = varying(attribute('tQ', 'vec3')), s = Q.x, a = Q.y, f = Q.z, T = normalize(varying(transformNormalToView(attribute('tA', 'vec3')))), Nn = normalize(varying(transformNormalToView(normalLocal))); let base: N = this.color, nn: N = Nn;
    if (look.strands) { const st = look.strands, r = varying(attribute('tA', 'vec3').length()), w = a.mul(st).add(s.div(r).mul(st * 0.42)), h = abs(sin(w.mul(0.5))), slope = cos(w.mul(0.5)).mul(sin(w.mul(0.5)).sign()).mul(0.75), B = cross(T, Nn), fine = sin(w.mul(7).add(a.mul(5))).mul(0.12); nn = normalize(Nn.sub(normalize(B.add(T.mul(0.42))).mul(slope.add(fine)))); base = mix(this.color.mul(0.28), this.color, smoothstep(0, 0.45, h)); base = mix(base, this.accent, smoothstep(0.96, 0.99, sin(w.div(st)))); mat.aoNode = smoothstep(0, 0.5, h).mul(0.6).add(0.4); }
    mat.normalNode = nn; mat.colorNode = look.paint ? look.paint(s, a, f, base) : base; mat.roughnessNode = float(look.rough ?? 0.62); mat.metalnessNode = float(look.metal ?? 0); if (look.clearcoat) mat.clearcoat = look.clearcoat; if (look.emissive) mat.emissiveNode = look.emissive(s, a, f); void vec3;
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.name = 'tube';
  }
  /** `pts` = x, y, z of the control points; `r` in metres, or a function of the fraction along the curve. */
  update(pts: ArrayLike<number>, r: number | ((f: number) => number), closed = true): void {
    const m = pts.length / 3, { rings, sides, c } = this, P = this.p.array as Float32Array, Nn = this.n.array as Float32Array, T = this.t.array as Float32Array, Q = this.q.array as Float32Array, at = (i: number) => (closed ? ((i % m) + m) % m : Math.min(m - 1, Math.max(0, i))) * 3;
    for (let i = 0; i <= rings; i++) { const x = (i / rings) * (closed ? m : m - 1), k = Math.floor(x), u = x - k, a = at(k - 1), b = at(k), d = at(k + 1), e = at(k + 2); for (let j = 0; j < 3; j++) { const p0 = pts[a + j], p1 = pts[b + j], p2 = pts[d + j], p3 = pts[e + j]; c[i * 3 + j] = 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u); } }
    const tan = (i: number, o: number[]) => { const a = i === 0 ? (closed ? rings - 1 : 0) : i - 1, b = i === rings ? (closed ? 1 : rings) : i + 1; let x = c[b * 3] - c[a * 3], y = c[b * 3 + 1] - c[a * 3 + 1], z = c[b * 3 + 2] - c[a * 3 + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; o[0] = x; o[1] = y; o[2] = z; return o; };
    const t0 = tan(0, [0, 0, 0]), t = [...t0]; let u = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const ortho = () => { const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]; u = [u[0] - d * t[0], u[1] - d * t[1], u[2] - d * t[2]]; const l = Math.hypot(u[0], u[1], u[2]) || 1; u = [u[0] / l, u[1] / l, u[2] / l]; }; ortho(); const first = [...u], U: number[][] = [], TT: number[][] = []; const len = [0];
    for (let i = 0; i <= rings; i++) { tan(i, t); ortho(); U.push([...u]); TT.push([...t]); if (i) len.push(len[i - 1] + Math.hypot(c[i * 3] - c[i * 3 - 3], c[i * 3 + 1] - c[i * 3 - 2], c[i * 3 + 2] - c[i * 3 - 1])); }
    let twist = 0; if (closed) { const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]; twist = Math.atan2(first[0] * w[0] + first[1] * w[1] + first[2] * w[2], first[0] * u[0] + first[1] * u[1] + first[2] * u[2]); }
    let o = 0; for (let i = 0; i <= rings; i++) { const [tx, ty, tz] = TT[i], [ax, ay, az] = U[i], bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax, f = i / rings, rr = typeof r === 'number' ? r : r(f);
      for (let j = 0; j <= sides; j++) { const a = (j / sides) * Math.PI * 2, w = a + twist * f, C = Math.cos(w), S = Math.sin(w), nx = ax * C + bx * S, ny = ay * C + by * S, nz = az * C + bz * S; P[o] = c[i * 3] + nx * rr; P[o + 1] = c[i * 3 + 1] + ny * rr; P[o + 2] = c[i * 3 + 2] + nz * rr; Nn[o] = nx; Nn[o + 1] = ny; Nn[o + 2] = nz; T[o] = tx * rr; T[o + 1] = ty * rr; T[o + 2] = tz * rr; Q[o] = len[i]; Q[o + 1] = a; Q[o + 2] = f; o += 3; } }
    for (const x of [this.p, this.n, this.t, this.q]) x.needsUpdate = true;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
