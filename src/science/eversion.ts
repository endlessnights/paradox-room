/**
 * Sphere eversion by Thurston's corrugations (the method of the film "Outside In", 1994).
 * One of n identical strips is computed; the others are copies turned about the z axis.
 * u in 0..2 runs from pole to pole, v in 0..1 across one strip, t in 0..5 is time:
 * corrugate, push the poles through, twist, push back, uncorrugate.
 */
export type P3 = [number, number, number];
const TAU = Math.PI * 2, S = (x: number) => Math.sin(x * TAU), C = (x: number) => Math.cos(x * TAU);
const mixv = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (x: number) => x * x * (3 - 2 * x), clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 0 at the poles, 1 at the equator. */
const tri = (u: number) => (u > 1 ? 2 - u : u), uInterp = (u: number) => smooth(clamp(tri(u)));
const arc = (u: number, v: number, x: number, y: number, z: number): P3 => [S(u / 4) * S(v) * x, S(u / 4) * C(v) * y, C(u / 4) * z];
const rotY = (p: P3, a: number): P3 => [p[0] * C(a) - p[2] * S(a), p[1], p[0] * S(a) + p[2] * C(a)], rotZ = (p: P3, a: number): P3 => [p[0] * C(a) + p[1] * S(a), -p[0] * S(a) + p[1] * C(a), p[2]];

/** Re-parametrisations that linger at the poles or at the equator. */
const slowEq = (x: number) => (x <= 1 ? 2 * x - x * x : x * x - 2 * x + 2), slowPole = (x: number) => (x <= 1 ? x * x : -x * x + 4 * x - 2);
const CAP = 0.9, FLAT = 0.5;
/** The smooth guide surface without corrugations; s runs 0..3 over the stages push, twist, push back. */
function guide(u: number, v: number, s: number): P3 {
  const p = slowEq(u), q = slowPole(u), k = uInterp(u);
  if (s <= 1) return mixv(arc(u, v, 1, 1, 1), mixv(arc(p, v, CAP, CAP, -1), arc(q, v, 1, 1, FLAT), k), s);
  if (s <= 2) { const a = (s - 1) * 0.5; return mixv(rotZ(arc(p, v, CAP, CAP, -1), u <= 1 ? a : -a), rotY(arc(q, v, 1, 1, FLAT), a), k); } // the caps turn in opposite directions
  return mixv(mixv(arc(p, v, -CAP, -CAP, -1), arc(q, v, -1, 1, -FLAT), k), arc(u, v, -1, -1, -1), s - 2);
}
const form = (u: number) => smooth(clamp(tri(u) * 1.06 - 0.05));
const scale = (u: number, n: number) => (-1.6 / n) * smooth(clamp(tri(u)));
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a: P3) => Math.hypot(a[0], a[1], a[2]), unit = (a: P3): P3 => mul(a, 1 / (len(a) || 1));

/** Everything about strip centre u that does not depend on v. */
export interface Spine { p: P3; w: P3; h: P3; bend: P3; form: number }
export function spine(u: number, t: number, n: number): Spine {
  const s = t <= 1 ? 0 : t >= 4 ? 3 : t - 1, k = t < 1 ? smooth(t) : t > 4 ? smooth(5 - t) : 1, e = 1e-4, u0 = Math.max(1e-3, Math.min(2 - 1e-3, u));
  const p = guide(u0, 0, s), du = unit(sub(guide(u0 + e, 0, s), guide(u0 - e, 0, s))), dv = sub(guide(u0, e, s), guide(u0, -e, s));
  const size = (x: number) => form(x) * k * scale(x, n), z = size(u0), dz = (size(u0 + e) - size(u0 - e)) / (2 * e), f = form(u0) * k;
  const h = unit(cross(du, dv)), w = unit(cross(h, du)); return { p, w: mul(w, z * 1.1), h: mul(h, z), bend: mul(du, dz), form: 2 * f - f * f };
}
/** Writes the point at v into out[o..o+2] without allocating. */
export function stripTo(sp: Spine, v: number, n: number, out: Float32Array | number[], o: number): void {
  const x = v - Math.floor(v); let height = 1 - C(x * 2); if (x > 0.25 && x < 0.75) height = 4 - height; height *= 0.6;
  const a = S(x * 2), b = 2 * (1 - C(x)) * (1 - sp.form) + height * sp.form, q = (height * height * b) / 64, { p, w, h, bend } = sp;
  const X = p[0] + w[0] * a + h[0] * b + bend[0] * q, Y = p[1] + w[1] * a + h[1] * b + bend[1] * q, c = C(v / n), s = S(v / n);
  out[o] = X * c + Y * s; out[o + 1] = -X * s + Y * c; out[o + 2] = p[2] + w[2] * a + h[2] * b + bend[2] * q;
}
export const strip = (sp: Spine, v: number, n: number): P3 => { const o: P3 = [0, 0, 0]; stripTo(sp, v, n, o, 0); return o; };
/** Point of the surface. */
export const evert = (u: number, v: number, t: number, n = 8): P3 => strip(spine(u, t, n), v, n);
/** Length of the normal, relative to the lengths of the two tangents: 0 would be a crease or a cusp. */
export function regularity(u: number, v: number, t: number, n = 8): number {
  const e = 2e-4, a = sub(evert(u + e, v, t, n), evert(u - e, v, t, n)), b = sub(evert(u, v + e, t, n), evert(u, v - e, t, n)), la = len(a), lb = len(b); return la < 1e-9 || lb < 1e-9 ? 0 : len(cross(a, b)) / (la * lb);
}
