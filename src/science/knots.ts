/** Knots and links as closed curves, and a rope that relaxes without ever passing through itself. */
const { sin, cos, PI, hypot } = Math, TAU = 2 * PI;
export type Curve = Float64Array; // x, y, z of every bead
export type KnotName = 'unknot' | 'trefoil' | 'eight' | 'cinque' | 'stevedore' | 'granny' | 'reef' | 'k74' | 't34';
export type LinkName = 'hopf' | 'solomon' | 'borromean' | 'whitehead' | 'chain' | 'free';

export const sample = (n: number, f: (t: number) => number[]): Curve => { const o = new Float64Array(n * 3); for (let i = 0; i < n; i++) { const p = f((i / n) * TAU); o[i * 3] = p[0]; o[i * 3 + 1] = p[1]; o[i * 3 + 2] = p[2]; } return o; };
/** Curve on a torus: p turns round the axis, q through the hole. */
export const torusKnot = (p: number, q: number, R = 1, r = 0.42) => (t: number): number[] => [(R + r * cos(q * t)) * cos(p * t), (R + r * cos(q * t)) * sin(p * t), r * sin(q * t)];
const lissajous = (nx: number, ny: number, nz: number, px: number, py: number) => (t: number): number[] => [cos(nx * t + px), cos(ny * t + py), 0.7 * cos(nz * t)];

export const KNOTS: Record<KnotName, { f: (t: number) => number[]; crossings: number; symbol: string }> = {
  unknot: { f: (t) => { const a = t; return [1.1 * cos(a) + 0.42 * cos(3 * a) + 0.25 * sin(5 * a), 1.0 * sin(a) - 0.45 * sin(3 * a) + 0.2 * cos(4 * a), 0.5 * sin(2 * a) + 0.32 * cos(5 * a)]; }, crossings: 0, symbol: '0₁' },
  trefoil: { f: torusKnot(2, 3), crossings: 3, symbol: '3₁' },
  eight: { f: (t) => [(2 + cos(2 * t)) * cos(3 * t) * 0.42, (2 + cos(2 * t)) * sin(3 * t) * 0.42, sin(4 * t) * 0.42], crossings: 4, symbol: '4₁' },
  cinque: { f: torusKnot(2, 5), crossings: 5, symbol: '5₁' },
  stevedore: { f: lissajous(3, 2, 5, 1.5, 0.2), crossings: 6, symbol: '6₁' },
  granny: { f: (t) => [(-22 * cos(t) - 128 * sin(t) - 44 * cos(3 * t) - 78 * sin(3 * t)) / 130, (-10 * cos(2 * t) - 27 * sin(2 * t) + 38 * cos(4 * t) + 46 * sin(4 * t)) / 80, (70 * cos(3 * t) - 40 * sin(3 * t)) / 130], crossings: 6, symbol: '3₁ # 3₁' },
  reef: { f: () => [0, 0, 0], crossings: 6, symbol: '3₁ # m3₁' },
  k74: { f: lissajous(2, 3, 7, 0.7, 0.2), crossings: 7, symbol: '7₄' },
  t34: { f: torusKnot(3, 4, 1, 0.45), crossings: 8, symbol: '8₁₉' },
};
export const LINKS: Record<LinkName, { parts: ((t: number) => number[])[]; }> = {
  hopf: { parts: [(t) => [cos(t) - 0.5, sin(t), 0], (t) => [cos(t) + 0.5, 0, sin(t)]] },
  solomon: { parts: [0, PI / 2].map((a) => (t: number) => [(1 + 0.42 * cos(2 * t + 2 * a)) * cos(t), (1 + 0.42 * cos(2 * t + 2 * a)) * sin(t), 0.42 * sin(2 * t + 2 * a)]) },
  borromean: { parts: [(t) => [1.25 * cos(t), 0.72 * sin(t), 0], (t) => [0, 1.25 * cos(t), 0.72 * sin(t)], (t) => [0.72 * sin(t), 0, 1.25 * cos(t)]] },
  whitehead: { parts: [(t) => [1.12 * cos(t), 1.12 * sin(t), 0], (t) => [1.45 * cos(t), 0.78 * sin(2 * t), 0.42 * sin(3 * t)]] },
  chain: { parts: [-1.5, -0.5, 0.5, 1.5].map((c, i) => (t: number) => (i % 2 ? [c * 0.95 + 0.72 * cos(t), 0, 0.72 * sin(t)] : [c * 0.95 + 0.72 * cos(t), 0.72 * sin(t), 0])) },
  free: { parts: [(t) => [cos(t), sin(t), -0.35], (t) => [cos(t) * 0.8 + 0.4, sin(t) * 0.8, 0.35]] },
};
/** Trefoils of equal or opposite handedness tied one after the other in the same cord. */
export function doubleTrefoil(n: number, mirror: boolean): Curve {
  // a long overhand knot along x, followed by its copy, closed by a wide arc
  const over = (s: number, m: number): number[] => { const t = (s - 0.5) * 5.2; return [(t ** 3 - 3 * t) * 0.085, (t ** 4 - 4 * t * t) * 0.085, (t ** 5 - 10 * t) * 0.0165 * m]; };
  const pts: number[][] = [], m = 60, a0 = over(0, 1), a1 = over(1, 1), w = a1[0] - a0[0];
  for (let i = 0; i <= m; i++) { const p = over(i / m, 1); pts.push([p[0] - w * 0.56, p[1] - a0[1] * 1, p[2]]); }
  for (let i = 0; i <= m; i++) { const p = over(i / m, mirror ? -1 : 1); pts.push([p[0] + w * 0.56, p[1] - a0[1], p[2]]); }
  const e = pts[pts.length - 1], s = pts[0]; for (let i = 1; i < 40; i++) { const a = (i / 40) * PI, c = (e[0] + s[0]) / 2, r = (e[0] - s[0]) / 2; pts.push([c + r * cos(a), e[1] + (1.5 + 0 * r) * sin(a) * 1.3, e[2] + (s[2] - e[2]) * (i / 40)]); }
  return resample(new Float64Array(pts.flat()), n);
}
export function resample(c: ArrayLike<number>, n: number): Curve {
  const m = c.length / 3, cum = [0]; for (let i = 0; i < m; i++) { const j = (i + 1) % m; cum.push(cum[i] + hypot(c[j * 3] - c[i * 3], c[j * 3 + 1] - c[i * 3 + 1], c[j * 3 + 2] - c[i * 3 + 2])); }
  const o = new Float64Array(n * 3); let k = 0; for (let i = 0; i < n; i++) { const s = (i / n) * cum[m]; while (cum[k + 1] < s) k++; const f = (s - cum[k]) / (cum[k + 1] - cum[k] || 1), j = (k + 1) % m; for (let d = 0; d < 3; d++) o[i * 3 + d] = c[k * 3 + d] + (c[j * 3 + d] - c[k * 3 + d]) * f; } return o;
}
export const curveLength = (c: ArrayLike<number>): number => { const m = c.length / 3; let s = 0; for (let i = 0; i < m; i++) { const j = (i + 1) % m; s += hypot(c[j * 3] - c[i * 3], c[j * 3 + 1] - c[i * 3 + 1], c[j * 3 + 2] - c[i * 3 + 2]); } return s; };

/** Closest points of the segments p-q and r-s; returns parameters and distance. */
export function segSeg(P: ArrayLike<number>, p: number, q: number, R: ArrayLike<number>, r: number, s: number, out: number[]): number {
  const ux = P[q] - P[p], uy = P[q + 1] - P[p + 1], uz = P[q + 2] - P[p + 2], vx = R[s] - R[r], vy = R[s + 1] - R[r + 1], vz = R[s + 2] - R[r + 2], wx = P[p] - R[r], wy = P[p + 1] - R[r + 1], wz = P[p + 2] - R[r + 2];
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz, D = a * c - b * b; let S = D > 1e-12 ? (b * e - c * d) / D : 0.5; S = S < 0 ? 0 : S > 1 ? 1 : S; let T = c > 1e-12 ? (b * S + e) / c : 0; if (T < 0) { T = 0; S = a > 1e-12 ? -d / a : 0; } else if (T > 1) { T = 1; S = a > 1e-12 ? (b - d) / a : 0; } S = S < 0 ? 0 : S > 1 ? 1 : S;
  const x = wx + S * ux - T * vx, y = wy + S * uy - T * vy, z = wz + S * uz - T * vz; out[0] = S; out[1] = T; out[2] = x; out[3] = y; out[4] = z; return hypot(x, y, z);
}
/** Gauss linking number of two closed curves, summed exactly over their segments (signed solid angles). */
export function linkingNumber(A: ArrayLike<number>, B: ArrayLike<number>): number {
  const n = A.length / 3, m = B.length / 3; let sum = 0; const v = (P: ArrayLike<number>, i: number, Q: ArrayLike<number>, j: number) => [Q[j * 3] - P[i * 3], Q[j * 3 + 1] - P[i * 3 + 1], Q[j * 3 + 2] - P[i * 3 + 2]], cr = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: number[]) => hypot(a[0], a[1], a[2]);
  const tri = (a: number[], b: number[], c: number[]) => { const la = len(a), lb = len(b), lc = len(c); return 2 * Math.atan2(dot(a, cr(b, c)), la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb); };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const i1 = (i + 1) % n, j1 = (j + 1) % m, a = v(A, i, B, j), b = v(A, i, B, j1), c = v(A, i1, B, j1), d = v(A, i1, B, j); sum += tri(a, b, c) + tri(a, c, d); }
  return sum / (4 * PI);
}

/**
 * Closed ropes made of beads. Position-based dynamics: constant segment length, bending, and contact between all
 * segments. Steps are limited to a fraction of the thickness, so a strand can never jump through another one.
 */
export class Ropes {
  readonly x: Float64Array; readonly v: Float64Array; readonly n: number; readonly start: number[] = []; readonly rest: number[] = []; readonly w: Float64Array; readonly closed: boolean[]; private q = [0, 0, 0, 0, 0];
  private prev: Float64Array; contacts = 0;
  constructor(curves: Curve[], public radius: number, readonly per: number) {
    this.n = curves.length * per; this.x = new Float64Array(this.n * 3); this.v = new Float64Array(this.n * 3); this.prev = new Float64Array(this.n * 3); this.w = new Float64Array(this.n).fill(1); this.closed = curves.map(() => true);
    curves.forEach((c, i) => { this.start.push(i * per); const r = resample(c, per); this.x.set(r, i * per * 3); this.rest.push(curveLength(r) / per); });
  }
  next(i: number): number { const r = Math.floor(i / this.per), k = i - r * this.per; return k === this.per - 1 ? (this.closed[r] ? r * this.per : -1) : i + 1; }
  /** One step. `force(i, x)` adds acceleration into `a`. */
  step(h: number, o: { damping: number; bend: number; repel: number; gravity: number; iterations: number; /** Smallest width of a closed ring as a fraction of its round diameter. */ stiff?: number; /** Rope that touches nothing any more. */ ghost?: number; floor?: number; pins?: { i: number; p: number[] }[] }): void {
    const { x, v, n, per, radius, prev } = this, d2 = 2 * radius, cap = radius * 0.5; prev.set(x);
    const keep = Math.exp(-o.damping * h), soft = d2 * 3.2;
    if (o.repel > 0) for (let i = 0; i < n; i += 2) for (let j = i + 2; j < n; j += 2) { // gentle charge, so that strands spread out
      const ri = (i / per) | 0, rj = (j / per) | 0; if (ri === rj) { const g = j - i; if (Math.min(g, per - g) < 8) continue; }
      const dx = x[i * 3] - x[j * 3], dy = x[i * 3 + 1] - x[j * 3 + 1], dz = x[i * 3 + 2] - x[j * 3 + 2], q = dx * dx + dy * dy + dz * dz + soft * soft * 0.1, f = (o.repel * h) / (q * Math.sqrt(q)); v[i * 3] += dx * f; v[i * 3 + 1] += dy * f; v[i * 3 + 2] += dz * f; v[j * 3] -= dx * f; v[j * 3 + 1] -= dy * f; v[j * 3 + 2] -= dz * f;
    }
    for (let i = 0; i < n; i++) { v[i * 3 + 1] -= o.gravity * h; let l = 0; for (let k = 0; k < 3; k++) { v[i * 3 + k] *= keep; l += v[i * 3 + k] ** 2; } l = Math.sqrt(l) * h; const s = l > cap ? cap / l : 1; for (let k = 0; k < 3; k++) x[i * 3 + k] += v[i * 3 + k] * h * s; }
    // A held bead is immovable; it approaches its target by less than half a thickness per step.
    const held = (o.pins ?? []).map((q) => { const i = q.i * 3, dx = q.p[0] - prev[i], dy = q.p[1] - prev[i + 1], dz = q.p[2] - prev[i + 2], l = hypot(dx, dy, dz), s = l > cap ? cap / l : 1; return [i, prev[i] + dx * s, prev[i + 1] + dy * s, prev[i + 2] + dz * s]; }), hold = () => { for (const q of held) { x[q[0]] = q[1]; x[q[0] + 1] = q[2]; x[q[0] + 2] = q[3]; } };
    for (let it = 0; it < o.iterations; it++) {
      hold();
      for (let r = 0; r < this.rest.length; r++) {
        const L = this.rest[r], b = r * per, m = this.closed[r] ? per : per - 1;
        for (let k = 0; k < m; k++) { const i = (b + k) * 3, j = (b + ((k + 1) % per)) * 3; const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], l = hypot(dx, dy, dz) || 1e-9, c = ((l - L) / l) * 0.5; x[i] += dx * c; x[i + 1] += dy * c; x[i + 2] += dz * c; x[j] -= dx * c; x[j + 1] -= dy * c; x[j + 2] -= dz * c; }
        if (o.bend > 0) for (let k = 0; k < (this.closed[r] ? per : per - 8); k++) for (const g of [2, 6]) { const i = (b + k) * 3, j = (b + ((k + g) % per)) * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], l = hypot(dx, dy, dz) || 1e-9, want = L * g * (g === 2 ? 0.99 : 0.955); if (l < want) { const c = ((l - want) / l) * 0.5 * o.bend; x[i] += dx * c; x[i + 1] += dy * c; x[i + 2] += dz * c; x[j] -= dx * c; x[j + 1] -= dy * c; x[j + 2] -= dz * c; } }
      }
      if (o.stiff) for (let r = 0; r < this.rest.length; r++) if (this.closed[r]) for (let k = 0; k < per / 2; k++) { const i = (r * per + k) * 3, j = (r * per + k + per / 2) * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], l = hypot(dx, dy, dz) || 1e-9, want = ((this.rest[r] * per) / PI) * o.stiff; if (l < want) { const c = ((l - want) / l) * 0.2; x[i] += dx * c; x[i + 1] += dy * c; x[i + 2] += dz * c; x[j] -= dx * c; x[j + 1] -= dy * c; x[j + 2] -= dz * c; } }
      this.collide(d2, o.ghost ?? -1); if (o.floor !== undefined) for (let i = 0; i < n; i++) if (x[i * 3 + 1] < o.floor + radius) { x[i * 3 + 1] = o.floor + radius; x[i * 3] = x[i * 3] * 0.6 + prev[i * 3] * 0.4; x[i * 3 + 2] = x[i * 3 + 2] * 0.6 + prev[i * 3 + 2] * 0.4; }
    }
    hold(); for (let i = 0; i < n * 3; i++) v[i] = (x[i] - prev[i]) / h;
  }
  /** Pushes touching segments apart. A uniform grid finds the neighbours. */
  private collide(d: number, ghost: number): void {
    const { x, n, per, q } = this, cell = Math.max(d, Math.max(...this.rest)) * 1.6, map = new Map<number, number[]>(); this.contacts = 0; const key = (a: number, b: number, c: number) => (a + 512) * 1048576 + (b + 512) * 1024 + (c + 512);
    for (let i = 0; i < n; i++) { const j = this.next(i); if (j < 0 || ((i / per) | 0) === ghost) continue; const a = Math.floor((x[i * 3] + x[j * 3]) / 2 / cell), b = Math.floor((x[i * 3 + 1] + x[j * 3 + 1]) / 2 / cell), c = Math.floor((x[i * 3 + 2] + x[j * 3 + 2]) / 2 / cell);
      for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) for (let dc = -1; dc <= 1; dc++) { const l = map.get(key(a + da, b + db, c + dc)); if (!l) continue;
        for (const k of l) { if (((i / per) | 0) === ((k / per) | 0)) { const g = Math.abs(i - k), near = Math.ceil((d * 1.35) / this.rest[(i / per) | 0]) + 1; if (Math.min(g, per - g) <= near) continue; } const m = this.next(k), dist = segSeg(x, i * 3, j * 3, x, k * 3, m * 3, q); if (dist >= d) continue; this.contacts++; const f = ((d - dist) / (dist || 1e-6)) * 0.5, S = q[0], T = q[1], s1 = (1 - S) ** 2 + S * S, s2 = (1 - T) ** 2 + T * T; for (let e = 0; e < 3; e++) { const g = q[2 + e] * f; x[i * 3 + e] += (g * (1 - S)) / s1; x[j * 3 + e] += (g * S) / s1; x[k * 3 + e] -= (g * (1 - T)) / s2; x[m * 3 + e] -= (g * T) / s2; } } }
      const h = key(a, b, c), l = map.get(h); if (l) l.push(i); else map.set(h, [i]); }
  }
  part(r: number): Float64Array { return this.x.subarray(r * this.per * 3, (r + 1) * this.per * 3); }
}
/** Alexander polynomial at t = −1 (the determinant) from a projection; tells many knots apart. */
export function knotDeterminant(c: ArrayLike<number>, dir: [number, number, number] = [0.31, 0.22, 0.92]): { det: number; crossings: number; writhe: number } {
  const n = c.length / 3, l = hypot(...dir), w = dir.map((x) => x / l), u0 = Math.abs(w[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], cr = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], uu = cr(w, u0), ul = hypot(uu[0], uu[1], uu[2]), u = uu.map((x) => x / ul), v = cr(w, u);
  const P = Array.from({ length: n }, (_, i) => { const p = [c[i * 3], c[i * 3 + 1], c[i * 3 + 2]], d = (a: number[]) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2]; return [d(u), d(v), d(w)]; });
  const X: { over: number; under: number; sign: number }[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const a = P[i], b = P[(i + 1) % n], e = P[j], f = P[(j + 1) % n], rx = b[0] - a[0], ry = b[1] - a[1], sx = f[0] - e[0], sy = f[1] - e[1], D = rx * sy - ry * sx; if (Math.abs(D) < 1e-14) continue; const s = ((e[0] - a[0]) * sy - (e[1] - a[1]) * sx) / D, t = ((e[0] - a[0]) * ry - (e[1] - a[1]) * rx) / D; if (s < 0 || s >= 1 || t < 0 || t >= 1) continue; const z1 = a[2] + s * (b[2] - a[2]), z2 = e[2] + t * (f[2] - e[2]); X.push(z1 > z2 ? { over: i + s, under: j + t, sign: Math.sign(D) } : { over: j + t, under: i + s, sign: -Math.sign(D) }); }
  const m = X.length, wr = X.reduce((s, q) => s + q.sign, 0); if (m < 2) return { det: 1, crossings: m, writhe: wr }; const U = X.map((q) => q.under).sort((a, b) => a - b), arc = (p: number) => { let k = 0; while (k < m && U[k] < p) k++; return k % m; };
  const M = X.map((q) => { const r = new Array(m).fill(0), k = U.indexOf(q.under); r[arc(q.over)] += 2; r[k] -= 1; r[(k + 1) % m] -= 1; return r; }).slice(1).map((r) => r.slice(1)); let det = 1; const z = m - 1;
  for (let i = 0; i < z; i++) { let p = i; for (let r = i; r < z; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; if (Math.abs(M[p][i]) < 1e-9) return { det: 0, crossings: m, writhe: wr }; [M[i], M[p]] = [M[p], M[i]]; det *= M[i][i]; for (let r = i + 1; r < z; r++) { const f = M[r][i] / M[i][i]; if (f) for (let k = i; k < z; k++) M[r][k] -= f * M[i][k]; } }
  return { det: Math.round(Math.abs(det)), crossings: m, writhe: wr };
}
export const knotCurve = (k: KnotName, n: number): Curve => (k === 'reef' || k === 'granny' ? doubleTrefoil(n, k === 'reef') : sample(n, KNOTS[k].f));
