/** Closed surfaces and maps between them, as plain functions. Angles in radians. */
const { sin, cos, PI } = Math;
export type P4 = [number, number, number, number];
export type P3 = [number, number, number];

/** Classic Klein bottle (Robert Israel's formula), u in 0..π, v in 0..2π; w separates the neck from the wall. (π, v) is the same point as (0, π − v). */
export function kleinBottle(u: number, v: number): P4 {
  const c = cos(u), s = sin(u), k = cos(v);
  const x = (-2 / 15) * c * (3 * k - 30 * s + 90 * c ** 4 * s - 60 * c ** 6 * s + 5 * c * k * s);
  const y = (-1 / 15) * s * (3 * k - 3 * c ** 2 * k - 48 * c ** 4 * k + 48 * c ** 6 * k - 60 * s + 5 * c * k * s - 5 * c ** 3 * k * s - 80 * c ** 5 * k * s + 80 * c ** 7 * k * s);
  return [x, y - 2, (2 / 15) * (3 + 5 * c * s) * sin(v), 1.3 * sin(2 * u)];
}
/** Figure-eight immersion, u and v in 0..2π. (2π, v) = (0, −v). */
export function kleinEight(u: number, v: number): P4 { const h = u / 2, r = 1.45 + 0.75 * (cos(h) * sin(v) - sin(h) * sin(2 * v)); return [r * cos(u), 0.85 * (sin(h) * sin(v) + cos(h) * sin(2 * v)), r * sin(u), 0.75 * cos(v)]; }
/** Embedding in R⁴ without self-intersection, u and v in 0..2π. */
export function klein4d(u: number, v: number): P4 { const r = 1.35 + 0.75 * cos(v), s = 0.9 * sin(v); return [r * cos(u), s * cos(u / 2), r * sin(u), s * sin(u / 2)]; }

/** Boy's surface after Bryant and Kusner: w = a + bi in the unit disc; boundary points w and −w coincide. */
export function boy(a: number, b: number): P3 {
  const mul = (p: number[], q: number[]) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]], w = [a, b], w2 = mul(w, w), w3 = mul(w2, w), w4 = mul(w2, w2), w6 = mul(w3, w3), S5 = Math.sqrt(5);
  const d = [w6[0] + S5 * w3[0] - 1, w6[1] + S5 * w3[1]], dd = d[0] * d[0] + d[1] * d[1], over = (n: number[]) => [n[0] * d[0] + n[1] * d[1], n[1] * d[0] - n[0] * d[1]];
  const G1 = -1.5 * over(mul(w, [1 - w4[0], -w4[1]]))[1], G2 = -1.5 * over(mul(w, [1 + w4[0], w4[1]]))[0], G3 = over([1 + w6[0], w6[1]])[1] - 0.5 * dd, g = G1 * G1 + G2 * G2 + G3 * G3;
  return [(G1 * dd) / g, (G2 * dd) / g, (G3 * dd) / g];
}
/** Steiner's Roman surface of a unit vector: antipodal points give the same image. */
export const roman = (x: number, y: number, z: number): P3 => [y * z, z * x, x * y];
export const crossCap = (x: number, y: number, z: number): P3 => [y * z, x * y, (x * x - y * y) / 2];

/** Gauss curvature of a torus with tube angle v (0 = outside). */
export const torusCurvature = (R: number, r: number, v: number): number => cos(v) / (r * (R + r * cos(v)));
/** Geodesic on a torus of revolution: state [φ, v, φ', v'] with unit speed. One RK4 step. */
export function torusGeodesic(s: number[], R: number, r: number, h: number): number[] {
  const f = (q: number[]) => { const rho = R + r * cos(q[1]), dr = -r * sin(q[1]); return [q[2], q[3], (-2 * dr * q[3] * q[2]) / rho, (rho * dr * q[2] * q[2]) / (r * r)]; };
  const add = (a: number[], b: number[], k: number) => a.map((x, i) => x + b[i] * k), a = f(s), b = f(add(s, a, h / 2)), c = f(add(s, b, h / 2)), d = f(add(s, c, h)); return s.map((x, i) => x + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i]));
}
export const torusSpeed = (s: number[], R: number, r: number): number => Math.hypot((R + r * cos(s[1])) * s[2], r * s[3]);
/** Clairaut's constant, conserved along a geodesic. */
export const clairaut = (s: number[], R: number, r: number): number => (R + r * cos(s[1])) ** 2 * s[2];
export const deg = (x: number): number => (x * 180) / PI;
