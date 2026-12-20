/**
 * Plane isometries of constant curvature k (+1 sphere, 0 plane, -1 hyperbolic plane)
 * in the stereographic / Poincare picture: z -> (a z + b) / (-k b* z + a*).
 * No three.js here.
 */
export type C = [number, number];
export interface Mob { a: C; b: C; k: number }
export const cmul = (p: C, q: C): C => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
export const cdiv = (p: C, q: C): C => { const d = q[0] * q[0] + q[1] * q[1]; return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d]; };
export const conj = (p: C): C => [p[0], -p[1]];
export const identity = (k: number): Mob => ({ a: [1, 0], b: [0, 0], k });
export function norm(m: Mob): Mob { const s = 1 / Math.sqrt(m.a[0] ** 2 + m.a[1] ** 2 + m.k * (m.b[0] ** 2 + m.b[1] ** 2)); return { a: [m.a[0] * s, m.a[1] * s], b: [m.b[0] * s, m.b[1] * s], k: m.k }; }
/** First q, then p. */
export function compose(p: Mob, q: Mob): Mob {
  const x = cmul(p.a, q.a), y = cmul(p.b, conj(q.b)), u = cmul(p.a, q.b), v = cmul(p.b, conj(q.a));
  return norm({ a: [x[0] - p.k * y[0], x[1] - p.k * y[1]], b: [u[0] + v[0], u[1] + v[1]], k: p.k });
}
export const inverse = (m: Mob): Mob => ({ a: conj(m.a), b: [-m.b[0], -m.b[1]], k: m.k });
export function apply(m: Mob, z: C): C { const n = cmul(m.a, z), d = cmul([-m.k * m.b[0], m.k * m.b[1]], z); return cdiv([n[0] + m.b[0], n[1] + m.b[1]], [d[0] + m.a[0], d[1] - m.a[1]]); }
/** Pure translation that carries the centre to p. */
export const translate = (p: C, k: number): Mob => norm({ a: [1, 0], b: p, k });
export const rotate = (t: number, k: number): Mob => ({ a: [Math.cos(t / 2), Math.sin(t / 2)], b: [0, 0], k });
/** Holonomy: how much the frame at the centre has turned. */
export const angleOf = (m: Mob): number => 2 * Math.atan2(m.a[1], m.a[0]);
/** Distance from the centre to a point of the picture. */
export const radius = (r: number, k: number): number => (k > 0 ? 2 * Math.atan(r) : k < 0 ? 2 * Math.atanh(Math.min(r, 1 - 1e-12)) : 2 * r);
export const chart = (d: number, k: number): number => (k > 0 ? Math.tan(d / 2) : k < 0 ? Math.tanh(d / 2) : d / 2);
export const distance = (p: C, q: C, k: number): number => { const w = apply(inverse(translate(p, k)), q); return radius(Math.hypot(w[0], w[1]), k); };

/** Curvature of a tiling with p-gons, q at every corner. */
export const curvatureOf = (p: number, q: number): number => { const s = 1 / p + 1 / q - 0.5; return Math.abs(s) < 1e-9 ? 0 : Math.sign(s); };
/** The third mirror of the fundamental triangle of {p, q}: a circle with centre c on the axis and radius r (a line x = c in the plane). */
export function mirror(p: number, q: number): { c: number; r: number; k: number; edge: number; corner: number } {
  const k = curvatureOf(p, q), sp = Math.sin(Math.PI / p), cq = Math.cos(Math.PI / q);
  if (!k) { const e = 0.28; return { c: e, r: 0, k, edge: e, corner: e / Math.cos(Math.PI / p) }; }
  const D = Math.sqrt(Math.abs(cq * cq - sp * sp)), c = cq / D, r = sp / D, edge = k < 0 ? c - r : r - c;
  const cosh = (Math.cos(Math.PI / p) / sp) * (cq / Math.sin(Math.PI / q)), R = k < 0 ? Math.acosh(cosh) : Math.acos(cosh);
  return { c, r, k, edge, corner: chart(R, k) };
}
/** Half turns about the midpoints of the sides: symmetries that carry the central tile to its neighbours. */
export function neighbours(p: number, q: number): Mob[] {
  const m = mirror(p, q), out: Mob[] = [];
  for (let i = 0; i < p; i++) { const a = (2 * Math.PI * i) / p, t = translate([m.edge * Math.cos(a), m.edge * Math.sin(a)], m.k); out.push(compose(compose(t, rotate(Math.PI, m.k)), inverse(t))); }
  return out;
}
/** Angles and area of a geodesic triangle. */
export function triangle(A: C, B: C, G: C, k: number): { angles: [number, number, number]; sides: [number, number, number]; excess: number } {
  const ang = (p: C, q: C, r: C) => { const t = inverse(translate(p, k)), u = apply(t, q), v = apply(t, r); let d = Math.abs(Math.atan2(u[1], u[0]) - Math.atan2(v[1], v[0])); if (d > Math.PI) d = 2 * Math.PI - d; return d; };
  const angles: [number, number, number] = [ang(A, B, G), ang(B, G, A), ang(G, A, B)];
  return { angles, sides: [distance(B, G, k), distance(G, A, k), distance(A, B, k)], excess: angles[0] + angles[1] + angles[2] - Math.PI };
}
/** Points of the shortest line from p to q. */
export function segment(p: C, q: C, k: number, n: number): C[] {
  const t = translate(p, k), w = apply(inverse(t), q), r = Math.hypot(w[0], w[1]) || 1e-12, d = radius(r, k), out: C[] = [];
  for (let i = 0; i <= n; i++) { const s = chart((d * i) / n, k) / r; out.push(apply(t, [w[0] * s, w[1] * s])); }
  return out;
}
