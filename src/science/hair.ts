/** Unit vectors tangent to a surface, combed by hand; counts the unavoidable crowns. */
export interface HairField { /** x, y, z of each root and its outward normal */ p: Float32Array; n: Float32Array; /** direction of lying, tangent to the surface */ d: Float32Array; tri: Uint32Array; near: Int32Array; k: number }
export interface Crown { tri: number; index: number; x: number; y: number; z: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Geodesic sphere with about 10·f²+2 vertices. */
export function icoSphere(f: number): { p: number[][]; tri: number[][] } {
  const t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]], F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const p: number[][] = [], tri: number[][] = [], id = new Map<string, number>(), add = (q: number[]) => { const l = Math.hypot(q[0], q[1], q[2]), u = q.map((x) => x / l), k = u.map((x) => Math.round(x * 1e5)).join(); let i = id.get(k); if (i === undefined) { i = p.length; p.push(u); id.set(k, i); } return i; };
  for (const [a, b, c] of F) { const g: number[][] = []; for (let i = 0; i <= f; i++) { g.push([]); for (let j = 0; j <= f - i; j++) { const k = f - i - j; g[i].push(add([0, 1, 2].map((d) => (V[a][d] * k + V[b][d] * i + V[c][d] * j) / f))); } } for (let i = 0; i < f; i++) for (let j = 0; j < f - i; j++) { tri.push([g[i][j], g[i + 1][j], g[i][j + 1]]); if (j < f - i - 1) tri.push([g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]]); } }
  return { p, tri };
}
export function torusMesh(nu: number, nv: number, R: number, r: number): { p: number[][]; n: number[][]; tri: number[][] } {
  const p: number[][] = [], n: number[][] = [], tri: number[][] = [], T = Math.PI * 2; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = (i / nu) * T, b = ((j + (i % 2) * 0.5) / nv) * T, c = Math.cos(b); p.push([(R + r * c) * Math.cos(a), r * Math.sin(b), (R + r * c) * Math.sin(a)]); n.push([c * Math.cos(a), Math.sin(b), c * Math.sin(a)]); }
  const at = (i: number, j: number) => (((i % nu) + nu) % nu) * nv + (((j % nv) + nv) % nv); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { if (i % 2) { tri.push([at(i, j), at(i + 1, j + 1), at(i + 1, j)], [at(i, j), at(i, j + 1), at(i + 1, j + 1)]); } else tri.push([at(i, j), at(i, j + 1), at(i + 1, j)], [at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]); } return { p, n, tri };
}
export function hairField(p: number[][], n: number[][], tri: number[][], start: (p: number[], n: number[]) => number[]): HairField {
  const N = p.length, K = 8, nb = Array.from({ length: N }, () => new Set<number>()); for (const [a, b, c] of tri) { nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); } const near = new Int32Array(N * K).fill(-1); nb.forEach((s, i) => [...s].slice(0, K).forEach((v, j) => { near[i * K + j] = v; }));
  const f: HairField = { p: new Float32Array(p.flat()), n: new Float32Array(n.flat()), d: new Float32Array(N * 3), tri: new Uint32Array(tri.flat()), near, k: K }; for (let i = 0; i < N; i++) setDir(f, i, start(p[i], n[i])); return f;
}
/** Projects a direction to the tangent plane and normalises it. */
export function setDir(f: HairField, i: number, v: ArrayLike<number>): void { const a = i * 3, n = f.n, k = v[0] * n[a] + v[1] * n[a + 1] + v[2] * n[a + 2]; let x = v[0] - k * n[a], y = v[1] - k * n[a + 1], z = v[2] - k * n[a + 2]; const l = Math.hypot(x, y, z); if (l < 1e-6) return; x /= l; y /= l; z /= l; f.d[a] = x; f.d[a + 1] = y; f.d[a + 2] = z; }
/** Hairs straighten along their neighbours. */
export function relax(f: HairField, rate: number): void { const N = f.d.length / 3, v = [0, 0, 0]; for (let i = 0; i < N; i++) { v[0] = v[1] = v[2] = 0; for (let j = 0; j < f.k; j++) { const q = f.near[i * f.k + j] * 3; if (q < 0) break; v[0] += f.d[q]; v[1] += f.d[q + 1]; v[2] += f.d[q + 2]; } const l = Math.hypot(v[0], v[1], v[2]); if (l < 1e-5) continue; for (let c = 0; c < 3; c++) v[c] = f.d[i * 3 + c] * (1 - rate) + (v[c] / l) * rate; setDir(f, i, v); } }
/** Comb stroke around point c: hairs within `r` turn towards `dir`. */
export function comb(f: HairField, c: ArrayLike<number>, dir: ArrayLike<number>, r: number, power = 0.6): void { const N = f.d.length / 3, v = [0, 0, 0]; for (let i = 0; i < N; i++) { const a = i * 3, d = Math.hypot(f.p[a] - c[0], f.p[a + 1] - c[1], f.p[a + 2] - c[2]); if (d > r) continue; const w = power * (1 - (d / r) ** 2); for (let k = 0; k < 3; k++) v[k] = f.d[a + k] * (1 - w) + dir[k] * w; setDir(f, i, v); } }
/** Triangles around which the hair turns a full circle; the indices of a closed surface always add up to χ. */
export function crowns(f: HairField): Crown[] {
  const out: Crown[] = [], N = f.d.length / 3, e = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const a = i * 3, q = f.near[i * f.k] * 3, n = [f.n[a], f.n[a + 1], f.n[a + 2]], v = [f.p[q] - f.p[a], f.p[q + 1] - f.p[a + 1], f.p[q + 2] - f.p[a + 2]], k = v[0] * n[0] + v[1] * n[1] + v[2] * n[2], l = Math.hypot(v[0] - k * n[0], v[1] - k * n[1], v[2] - k * n[2]); for (let c = 0; c < 3; c++) e[a + c] = (v[c] - k * n[c]) / l; }
  const ang = (i: number, v: ArrayLike<number>, o = 0) => { const a = i * 3, n = f.n, ex = e[a], ey = e[a + 1], ez = e[a + 2], bx = n[a + 1] * ez - n[a + 2] * ey, by = n[a + 2] * ex - n[a] * ez, bz = n[a] * ey - n[a + 1] * ex; return Math.atan2(v[o] * bx + v[o + 1] * by + v[o + 2] * bz, v[o] * ex + v[o + 1] * ey + v[o + 2] * ez); };
  // Discrete connection: the edge itself is the common reference direction of both ends.
  const trans = (i: number, j: number) => { const v = [f.p[j * 3] - f.p[i * 3], f.p[j * 3 + 1] - f.p[i * 3 + 1], f.p[j * 3 + 2] - f.p[i * 3 + 2]]; return [ang(i, v), ang(j, v)]; };
  for (let t = 0; t < f.tri.length; t += 3) { const V = [f.tri[t], f.tri[t + 1], f.tri[t + 2]]; let sum = 0, hol = 0; for (let k = 0; k < 3; k++) { const i = V[k], j = V[(k + 1) % 3], [a, b] = trans(i, j), hi = ang(i, f.d, i * 3) - a, hj = ang(j, f.d, j * 3) - b; sum += wrap(hj - hi); const c = V[(k + 2) % 3], prev = trans(c, i)[1]; hol += wrap(a - prev); } const ix = Math.round((sum + hol) / (Math.PI * 2)) - 1; // the hair turns relative to the edges, and the edges themselves make one turn
    if (ix) out.push({ tri: t / 3, index: ix, x: (f.p[V[0] * 3] + f.p[V[1] * 3] + f.p[V[2] * 3]) / 3, y: (f.p[V[0] * 3 + 1] + f.p[V[1] * 3 + 1] + f.p[V[2] * 3 + 1]) / 3, z: (f.p[V[0] * 3 + 2] + f.p[V[1] * 3 + 2] + f.p[V[2] * 3 + 2]) / 3 }); }
  return out;
}
