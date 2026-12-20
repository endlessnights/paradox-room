/**
 * Regular honeycombs {p, q, r} of the three-sphere, of flat space and of hyperbolic space,
 * described by the four mirrors of their fundamental tetrahedron. Points are 4-vectors in the metric
 * diag(1, 1, 1, k); in flat space the fourth coordinate is simply 1. No three.js here.
 */
export type V4 = [number, number, number, number];
/** Column vectors: images of the three axes and of the base point. */
export type Pose = [V4, V4, V4, V4];
export interface Honeycomb { k: number; n: V4[]; /** n as covectors: the signed distance test is dot(p, m). */ m: V4[]; vertex: V4; h: number; faces: [number, number, number][] }
export const dot4 = (a: V4, b: V4): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
const cosPi = (n: number) => Math.cos(Math.PI / n);

export function honeycomb(p: number, q: number, r: number, flat = 0.8): Honeycomb {
  const sp = Math.sin(Math.PI / p), cp = cosPi(p), y = -cosPi(q) / sp, z = Math.sqrt(1 - y * y), v = -cosPi(r) / z, d = v * v - 1, k = Math.abs(d) < 1e-9 ? 0 : d > 0 ? -1 : 1;
  const s = Math.sqrt(Math.abs(d)), w = k * s, h = k < 0 ? Math.asinh(s) : k > 0 ? Math.asin(s) : flat;
  const n: V4[] = [[1, 0, 0, 0], [-cp, sp, 0, 0], [0, y, z, 0], [0, 0, v, w]], m: V4[] = [n[0], n[1], n[2], [0, 0, v, k ? k * w : flat]];
  const a: V4 = [1, cp / sp, (-y * cp) / sp / z, 0]; let vertex: V4;
  if (k) { a[3] = (-v * a[2]) / (k * w); const l = Math.sqrt(Math.abs(a[0] ** 2 + a[1] ** 2 + a[2] ** 2 + k * a[3] ** 2)); vertex = a.map((x) => x / l) as V4; } else { const l = flat / a[2]; vertex = [a[0] * l, a[1] * l, flat, 1]; }
  const faces: [number, number, number][] = [[0, 0, 1]];
  for (let i = 0; i < faces.length && i < 200; i++) for (let j = 0; j < 3; j++) { const f = faces[i], t = 2 * (f[0] * n[j][0] + f[1] * n[j][1] + f[2] * n[j][2]), g: [number, number, number] = [f[0] - t * n[j][0], f[1] - t * n[j][1], f[2] - t * n[j][2]]; if (!faces.some((e) => Math.hypot(e[0] - g[0], e[1] - g[1], e[2] - g[2]) < 1e-6)) faces.push(g); }
  return { k, n, m, vertex, h, faces };
}
export const C = (t: number, k: number): number => (k < 0 ? Math.cosh(t) : k > 0 ? Math.cos(t) : 1);
export const S = (t: number, k: number): number => (k < 0 ? Math.sinh(t) : k > 0 ? Math.sin(t) : t);
/** Moves by t along the unit direction u from the base point. */
export function shift(u: readonly number[], t: number, k: number): Pose {
  const c = C(t, k), s = S(t, k), col = (i: number): V4 => [0, 1, 2].map((j) => (i === j ? 1 : 0) + (c - 1) * u[i] * u[j]).concat(-k * s * u[i]) as V4;
  return [col(0), col(1), col(2), [s * u[0], s * u[1], s * u[2], c]];
}
export const mulV = (a: Pose, v: V4): V4 => [0, 1, 2, 3].map((j) => a[0][j] * v[0] + a[1][j] * v[1] + a[2][j] * v[2] + a[3][j] * v[3]) as V4;
export const mul = (a: Pose, b: Pose): Pose => b.map((c) => mulV(a, c)) as Pose;
/** Brings the base point of a pose into the fundamental tetrahedron by reflections; returns how many were needed. */
export function fold(a: Pose, g: Honeycomb, limit = 400): number {
  let n = 0;
  for (let again = true; again && n < limit; ) { again = false; for (let i = 0; i < 4; i++) if (dot4(a[3], g.m[i]) < -1e-9) { for (const c of a) { const t = 2 * dot4(c, g.m[i]); for (let j = 0; j < 4; j++) c[j] -= t * g.n[i][j]; } n++; again = true; } }
  return n;
}
/** Number of cells of a spherical honeycomb, found by reflecting the centre about. */
export function countCells(g: Honeycomb, max = 2000): number {
  const c: V4[] = [[0, 0, 0, 1]], key = (v: V4) => v.map((x) => Math.round(x * 1e4) + 0).join(), seen = new Set([key(c[0])]);
  for (let i = 0; i < c.length && c.length < max; i++) for (let j = 0; j < 4; j++) { const t = 2 * dot4(c[i], g.m[j]), v = c[i].map((x, q) => x - t * g.n[j][q]) as V4, s = key(v); if (!seen.has(s)) { seen.add(s); c.push(v); } }
  return c.length;
}
