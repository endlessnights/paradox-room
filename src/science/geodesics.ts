/** Shortest lines on curved surfaces given by an implicit function F(x, y, z) = 0. No three.js here. */
export type P3 = [number, number, number];
export interface Surface { f(p: P3): number; grad(p: P3): P3; inside(p: P3): boolean; /** Parametrisation for drawing, u and v in 0..1. */ at(u: number, v: number): P3; start: P3; closed?: boolean }
const d3 = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], TAU = Math.PI * 2;
const pol = (r: number, y: number, a: number): P3 => [r * Math.cos(a), y, r * Math.sin(a)];
const field = (h: (x: number, z: number) => number, hx: (x: number, z: number) => number, hz: (x: number, z: number) => number, r: number, start: [number, number]): Surface => ({ f: (p) => p[1] - h(p[0], p[2]), grad: (p) => [-hx(p[0], p[2]), 1, -hz(p[0], p[2])], inside: (p) => p[0] ** 2 + p[2] ** 2 < r * r, at: (u, v) => { const q = r * Math.max(v, 1e-4), x = q * Math.cos(u * TAU), z = -q * Math.sin(u * TAU); return [x, h(x, z), z]; }, start: [start[0], h(...start), start[1]] });
const horn = (q: number) => { const s = Math.sqrt(Math.max(0, 1 - q * q)); return Math.log((1 + s) / q) - s; };
const R = 0.72, r = 0.33, e = (x: number, z: number) => Math.exp(-2.4 * (x * x + z * z));
export const SURFACES: Record<string, Surface> = {
  hill: field((x, z) => 1.1 * e(x, z) - 0.45, (x, z) => -5.28 * x * e(x, z), (x, z) => -5.28 * z * e(x, z), 1.15, [-0.95, 0.25]),
  saddle: field((x, z) => 0.6 * (x * x - z * z), (x) => 1.2 * x, (_x, z) => -1.2 * z, 1.05, [-0.25, 0.3]),
  sphere: { f: (p) => d3(p, p) - 0.81, grad: (p) => [2 * p[0], 2 * p[1], 2 * p[2]], inside: () => true, at: (u, v) => pol(0.9 * Math.sin(v * Math.PI), -0.9 * Math.cos(v * Math.PI), u * TAU), start: [0.2, 0.3, Math.sqrt(0.81 - 0.13)], closed: true },
  torus: { f: (p) => { const q = Math.hypot(p[0], p[2]) - R; return q * q + p[1] * p[1] - r * r; }, grad: (p) => { const l = Math.hypot(p[0], p[2]), q = (2 * (l - R)) / l; return [q * p[0], 2 * p[1], q * p[2]]; }, inside: () => true, at: (u, v) => pol(R + r * Math.cos(v * TAU), r * Math.sin(v * TAU), u * TAU), start: [0.1, 0.2, Math.sqrt((R + Math.sqrt(r * r - 0.04)) ** 2 - 0.01)], closed: true },
  horn: { f: (p) => p[1] + 0.62 - horn(Math.min(1, Math.hypot(p[0], p[2]))), grad: (p) => { const l = Math.min(1, Math.hypot(p[0], p[2])), q = Math.sqrt(Math.max(0, 1 - l * l)) / (l * l); return [q * p[0], 1, q * p[2]]; }, inside: (p) => { const l = Math.hypot(p[0], p[2]); return l < 0.998 && l > 0.155; }, at: (u, v) => { const q = 0.15 + 0.85 * (1 - v) ** 1.6; return pol(q, horn(q) - 0.62, u * TAU); }, start: [0.15, horn(Math.hypot(0.15, 0.5)) - 0.62, 0.5] },
  waist: { f: (p) => p[0] ** 2 + p[2] ** 2 - 0.6 * p[1] ** 2 - 0.16, grad: (p) => [2 * p[0], -1.2 * p[1], 2 * p[2]], inside: (p) => Math.abs(p[1]) < 0.92, at: (u, v) => { const y = 0.93 * (2 * v - 1); return pol(Math.sqrt(0.16 + 0.6 * y * y), y, u * TAU); }, start: [0.1, -0.5, Math.sqrt(0.16 + 0.15 - 0.01)] },
};
/** Hessian of F from differences of the exact gradient. */
function hess(s: Surface, p: P3): number[][] { const h = 1e-4, o: number[][] = []; for (let i = 0; i < 3; i++) { const a = [...p] as P3, b = [...p] as P3; a[i] += h; b[i] -= h; const g = s.grad(a), k = s.grad(b); o.push([0, 1, 2].map((j) => (g[j] - k[j]) / (2 * h))); } return o; }
export function project(s: Surface, p: P3): P3 { let q = [...p] as P3; for (let i = 0; i < 4; i++) { const g = s.grad(q), k = s.f(q) / d3(g, g); q = [q[0] - k * g[0], q[1] - k * g[1], q[2] - k * g[2]]; } return q; }
export function normal(s: Surface, p: P3): P3 { const g = s.grad(p), l = Math.hypot(...g); return [g[0] / l, g[1] / l, g[2] / l]; }
export function curvature(s: Surface, p: P3): number {
  const g = s.grad(p), H = hess(s, p), c = (i: number, j: number) => { const a = (i + 1) % 3, b = (i + 2) % 3, x = (j + 1) % 3, y = (j + 2) % 3; return H[a][x] * H[b][y] - H[a][y] * H[b][x]; };
  let k = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) k += g[i] * c(i, j) * g[j]; return k / d3(g, g) ** 2;
}
/** Direction in the tangent plane: the world x axis turned by the angle a about the normal. */
export function heading(s: Surface, p: P3, a: number): P3 {
  const n = normal(s, p), b: P3 = Math.abs(n[0]) > 0.95 ? [0, 0, 1] : [1, 0, 0], k = d3(b, n), x: P3 = [b[0] - k * n[0], b[1] - k * n[1], b[2] - k * n[2]], l = Math.hypot(...x); for (let i = 0; i < 3; i++) x[i] /= l;
  const y: P3 = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]], c = Math.cos(a), q = Math.sin(a); return [x[0] * c + y[0] * q, x[1] * c + y[1] * q, x[2] * c + y[2] * q];
}
/** Walks straight ahead from p along the unit tangent v; stops at the edge of the surface. */
export function trace(s: Surface, p: P3, v: P3, length: number, step: number): P3[] {
  const acc = (x: P3, u: P3): P3 => { const g = s.grad(x), H = hess(s, x); let q = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) q += u[i] * H[i][j] * u[j]; q /= -d3(g, g); return [g[0] * q, g[1] * q, g[2] * q]; };
  const add = (a: P3, b: P3, k: number): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], out: P3[] = [p]; let x = p, u = v;
  for (let i = 0; i < Math.round(length / step); i++) {
    const a1 = acc(x, u), u2 = add(u, a1, step / 2), x2 = add(x, u, step / 2), a2 = acc(x2, u2), u3 = add(u, a2, step / 2), x3 = add(x, u2, step / 2), a3 = acc(x3, u3), u4 = add(u, a3, step), x4 = add(x, u3, step), a4 = acc(x4, u4);
    x = [0, 1, 2].map((j) => x[j] + (step / 6) * (u[j] + 2 * u2[j] + 2 * u3[j] + u4[j])) as P3; u = [0, 1, 2].map((j) => u[j] + (step / 6) * (a1[j] + 2 * a2[j] + 2 * a3[j] + a4[j])) as P3;
    if (!s.inside(x) || !Number.isFinite(x[0])) break; x = project(s, x); const n = normal(s, x), k = d3(u, n); u = add(u, n, -k); const l = Math.hypot(...u); u = [u[0] / l, u[1] / l, u[2] / l]; out.push(x);
  }
  return out;
}
