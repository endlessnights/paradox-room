/** Four-dimensional geometry of the gallery: hinged nets, knots that come undone, Hopf fibres, slices. */
import { norm4, type M4, type V4 } from './math4';
import { KNOTS, knotCurve } from './knots';

// ---------------------------------------------------------------- nets
/**
 * The eight cubes of a tesseract (half edge 1) opened by `a` (0 = closed, 1 = flat cross).
 * Cube 0 stays in the hyperplane w = -1, six neighbours turn about their common square,
 * the last one hangs on the lower neighbour. Every step is a rigid rotation in 4D.
 */
export function tesseractNet(a: number): V4[][] {
  const th = (1 - a) * Math.PI / 2, c = Math.cos(th), s = Math.sin(th), c2 = Math.cos(2 * th), s2 = Math.sin(2 * th), B = [-1, 1], out: V4[][] = [];
  out.push(B.flatMap((x) => B.flatMap((y) => B.map((z) => [x, y, z, -1] as V4))));
  for (const [axis, sg] of [[0, 1], [0, -1], [1, 1], [2, 1], [2, -1], [1, -1]] as const) {
    const o = [0, 1, 2].filter((k) => k !== axis); out.push([0, 2].flatMap((t) => B.flatMap((p) => B.map((q) => { const v: V4 = [0, 0, 0, -1 + t * s]; v[axis] = sg * (1 + t * c); v[o[0]] = p; v[o[1]] = q; return v; }))));
  }
  out.push([0, 2].flatMap((t) => B.flatMap((p) => B.map((q) => [p, -1 - 2 * c - t * c2, q, -1 + 2 * s + t * s2] as V4))));
  return out;
}
/** Edges and faces of a cube whose corners are numbered by three bits. */
export const CUBE_EDGES: [number, number][] = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [1, 2, 4].filter((b) => !(i & b)).map((b) => [i, i | b] as [number, number]));
export const CUBE_FACES: number[][] = [1, 2, 4].flatMap((n) => { const [p, q] = [1, 2, 4].filter((b) => b !== n); return [0, n].map((o) => [o, o | p, o | p | q, o | q]); });

// ---------------------------------------------------------------- Hopf fibration
/** Point of the fibre over the point (x, y, z) of the unit sphere. z is the polar axis. */
export function hopfFibre(b: ArrayLike<number>, t: number): V4 {
  const th = Math.acos(Math.max(-1, Math.min(1, b[2]))), ph = Math.atan2(b[1], b[0]), c = Math.cos(th / 2), s = Math.sin(th / 2); return [c * Math.cos(t + ph), c * Math.sin(t + ph), s * Math.cos(t), s * Math.sin(t)];
}
export const hopfMap = (v: ArrayLike<number>): [number, number, number] => [2 * (v[0] * v[2] + v[1] * v[3]), 2 * (v[1] * v[2] - v[0] * v[3]), v[0] ** 2 + v[1] ** 2 - v[2] ** 2 - v[3] ** 2];

// ---------------------------------------------------------------- orientation
/** Rotation (column-major) that carries direction `d` to the +w axis. */
export function alignW(d: V4): M4 {
  const cols: V4[] = [norm4(d)], E: V4[] = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  while (cols.length < 4) { let best: V4 | null = null, bl = 0; for (const e of E) { const v = [...e] as V4; for (const c of cols) { const k = v[0] * c[0] + v[1] * c[1] + v[2] * c[2] + v[3] * c[3]; for (let i = 0; i < 4; i++) v[i] -= k * c[i]; } const l = Math.hypot(...v); if (l > bl + 1e-9) { bl = l; best = v.map((x) => x / l) as V4; } } cols.push(best!); }
  const R = [cols[1], cols[2], cols[3], cols[0]], m = new Float64Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) m[c * 4 + r] = R[r][c]; return m;
}

// ---------------------------------------------------------------- ordinary polyhedra, for comparison
const PHI = (1 + Math.sqrt(5)) / 2; export type V3 = [number, number, number];
const signs = (p: V3): V3[] => { const s = new Map<string, V3>(); for (let i = 0; i < 8; i++) { const v = p.map((x, k) => (i >> k) & 1 ? -x : x) as V3; s.set(v.map((x) => x + 0).join(), v); } return [...s.values()]; }, cyc = (p: V3): V3[] => [p, [p[1], p[2], p[0]], [p[2], p[0], p[1]]];
export const SOLIDS: Record<'tetra' | 'cube' | 'octa' | 'rhombic' | 'dodeca' | 'icosa', V3[]> = {
  tetra: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]], cube: signs([1, 1, 1]), octa: cyc([1, 0, 0]).flatMap(signs), rhombic: [...signs([1, 1, 1]), ...cyc([2, 0, 0]).flatMap(signs)],
  dodeca: [...signs([1, 1, 1]), ...cyc([0, 1 / PHI, PHI]).flatMap(signs)], icosa: cyc([0, 1, PHI]).flatMap(signs),
};
export function solid(name: keyof typeof SOLIDS): { v: V3[]; e: [number, number][] } {
  const raw = SOLIDS[name].filter((p, i, a) => a.findIndex((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-9) === i), R = Math.max(...raw.map((p) => Math.hypot(...p))), v = raw.map((p) => p.map((x) => x / R) as V3), D = (i: number, j: number) => Math.hypot(v[i][0] - v[j][0], v[i][1] - v[j][1], v[i][2] - v[j][2]); let min = Infinity; for (let i = 0; i < v.length; i++) for (let j = 0; j < i; j++) min = Math.min(min, D(i, j));
  const e: [number, number][] = []; for (let i = 0; i < v.length; i++) for (let j = 0; j < i; j++) if (D(i, j) < min * 1.001) e.push([j, i]); return { v, e };
}
/** Polygon cut from a convex solid by the plane y = h, ordered around its centre. */
export function slice3(v: ArrayLike<number>[], e: [number, number][], h: number): [number, number][] {
  const p: [number, number][] = []; for (const [i, j] of e) { const a = v[i][1] - h + 1e-9, b = v[j][1] - h + 1e-9; if (a > 0 === b > 0) continue; const t = a / (a - b), q: [number, number] = [v[i][0] + (v[j][0] - v[i][0]) * t, v[i][2] + (v[j][2] - v[i][2]) * t]; if (!p.some((r) => Math.hypot(r[0] - q[0], r[1] - q[1]) < 1e-5)) p.push(q); }
  const cx = p.reduce((s, q) => s + q[0], 0) / (p.length || 1), cy = p.reduce((s, q) => s + q[1], 0) / (p.length || 1); return p.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
}

// ---------------------------------------------------------------- a knot in four dimensions
/**
 * A closed, inextensible, slightly stiff charged thread. `free` opens the fourth direction. In 3D the
 * strands repel each other and a knot can only tighten into its most symmetric shape; in 4D there is room
 * to pass beside any strand, and the thread opens into a round circle.
 */
export class Thread4 {
  readonly p: Float64Array; private q: Float64Array; private f: Float64Array; private v: Float64Array; readonly seg: number; free = 0; private noise = 1e-3; charge = 1; minD = 0; minShadow = 0; time = 0;
  constructor(readonly n: number, readonly length: number) { this.p = new Float64Array(n * 4); this.q = new Float64Array(n * 4); this.f = new Float64Array(n * 4); this.v = new Float64Array(n * 4); this.seg = length / n; }
  load(pts: ArrayLike<number>, noise = 1e-3): void {
    const n = this.n, m = pts.length / 3, L = [0], at = (i: number) => (i % m) * 3; for (let i = 0; i < m; i++) { const a = at(i), b = at(i + 1); L.push(L[i] + Math.hypot(pts[b] - pts[a], pts[b + 1] - pts[a + 1], pts[b + 2] - pts[a + 2])); } const k = this.length / L[m]; let j = 0;
    for (let i = 0; i < n; i++) { const s = (i / n) * L[m]; while (L[j + 1] < s) j++; const t = (s - L[j]) / (L[j + 1] - L[j]), a = at(j), b = at(j + 1); for (let c = 0; c < 3; c++) this.p[i * 4 + c] = (pts[a + c] + (pts[b + c] - pts[a + c]) * t) * k; this.p[i * 4 + 3] = 0; }
    this.noise = noise; this.v.fill(0); this.centre(); this.measure();
  }
  private centre(): void { const c = [0, 0, 0, 0], { n, p } = this; for (let i = 0; i < n * 4; i++) c[i & 3] += p[i] / n; for (let i = 0; i < n * 4; i++) p[i] -= c[i & 3]; }
  /** One step of damped motion; `dt` around 1/60. `hold` = node pulled to a target. */
  step(dt: number, hold?: { i: number; x: ArrayLike<number> }): void {
    const { n, p, f, v, q, seg } = this, r0 = seg * 5, K = this.charge * seg * seg * 0.9, W = this.free, D = seg * 1.7, near2 = (seg * 2.6) ** 2, close: number[] = []; f.fill(0);
    for (let i = 0; i < n; i++) for (let j = i + 3; j < n; j++) { const gap = Math.min(j - i, n - j + i); if (gap < 3) continue; const a = i * 4, b = j * 4, x = p[a] - p[b], y = p[a + 1] - p[b + 1], z = p[a + 2] - p[b + 2], w = p[a + 3] - p[b + 3], d2 = x * x + y * y + z * z + w * w + 1e-8; if (d2 < near2 && gap > 4) close.push(i, j); const near = d2 < r0 * r0 ? 3 * (1 - Math.sqrt(d2) / r0) : 0, g = (K / d2) * (1 / Math.sqrt(d2) + near / seg) ; f[a] += x * g; f[b] -= x * g; f[a + 1] += y * g; f[b + 1] -= y * g; f[a + 2] += z * g; f[b + 2] -= z * g; f[a + 3] += w * g; f[b + 3] -= w * g; }
    if (W > 0 && this.range() < 1e-6) for (let i = 0; i < n; i++) p[i * 4 + 3] = this.noise * (Math.sin(i * 2.399 + 0.7) + Math.cos((i / n) * Math.PI * 4 + 1));
    const B = 26; for (let i = 0; i < n; i++) { const a = i * 4, l = ((i + n - 1) % n) * 4, r = ((i + 1) % n) * 4; for (let c = 0; c < 4; c++) { const k = B * (p[l + c] + p[r + c] - 2 * p[a + c]); f[a + c] += k; f[l + c] -= k / 2; f[r + c] -= k / 2; } }
    const damp = Math.exp(-dt * 3.2), max = seg * 0.22; for (let i = 0; i < n; i++) { const a = i * 4; q[a] = p[a]; q[a + 1] = p[a + 1]; q[a + 2] = p[a + 2]; q[a + 3] = p[a + 3]; let l = 0; for (let c = 0; c < 4; c++) { v[a + c] = (v[a + c] + f[a + c] * dt) * damp; if (c === 3) v[a + c] *= W; l += (v[a + c] * dt) ** 2; } l = Math.sqrt(l); const k = l > max ? max / l : 1; for (let c = 0; c < 4; c++) p[a + c] += v[a + c] * dt * k; if (W < 1) p[a + 3] *= 1 - (1 - W) * Math.min(1, dt * 2); }
    if (hold) for (let c = 0; c < 3; c++) { const a = hold.i * 4 + c; p[a] += Math.max(-max, Math.min(max, hold.x[c] - p[a])); }
    for (let it = 0; it < 12; it++) { for (let m = 0; m < close.length; m += 2) { const a = close[m] * 4, b = close[m + 1] * 4, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], w = p[b + 3] - p[a + 3], d = Math.sqrt(x * x + y * y + z * z + w * w) || 1e-9; if (d >= D) continue; const k = (0.5 * (d - D)) / d; p[a] += x * k; p[a + 1] += y * k; p[a + 2] += z * k; p[a + 3] += w * k; p[b] -= x * k; p[b + 1] -= y * k; p[b + 2] -= z * k; p[b + 3] -= w * k; } for (let i = 0; i < n; i++) { const a = i * 4, b = ((i + 1) % n) * 4, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], w = p[b + 3] - p[a + 3], d = Math.sqrt(x * x + y * y + z * z + w * w) || 1e-9, k = (0.5 * (d - seg)) / d; p[a] += x * k; p[a + 1] += y * k; p[a + 2] += z * k; p[a + 3] += w * k; p[b] -= x * k; p[b + 1] -= y * k; p[b + 2] -= z * k; p[b + 3] -= w * k; } }
    if (W === 0) for (let i = 3; i < n * 4; i += 4) p[i] = Math.abs(p[i]) < 1e-3 ? 0 : p[i];
    for (let i = 0; i < n * 4; i++) v[i] = (p[i] - q[i]) / dt; this.centre(); this.time += dt;
  }
  /** Smallest distance between far strands, in 4D and in the visible shadow. */
  measure(): void { const { n, p } = this; let a4 = Infinity, a3 = Infinity; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const g = Math.min(j - i, n - j + i); if (g < 8) continue; const a = i * 4, b = j * 4, d = (p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2, w = (p[a + 3] - p[b + 3]) ** 2; if (d < a3) a3 = d; if (d + w < a4) a4 = d + w; } this.minD = Math.sqrt(a4); this.minShadow = Math.sqrt(a3); }
  /** 1 for a perfect circle. */
  roundness(): number { const { n, p } = this; let s = 0; for (let i = 0; i < n; i++) s += Math.hypot(p[i * 4], p[i * 4 + 1], p[i * 4 + 2], p[i * 4 + 3]) / n; return s / (this.length / (2 * Math.PI)); }
  range(): number { let m = 0; for (let i = 3; i < this.n * 4; i += 4) m = Math.max(m, Math.abs(this.p[i])); return m; }
}
export { KNOTS, knotCurve };
