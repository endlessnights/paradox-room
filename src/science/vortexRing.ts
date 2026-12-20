/** Thin circular vortices sharing one axis. A ring sits at x, has radius r, circulation g and core radius a. */
export interface Ring { x: number; r: number; g: number; a: number }
/** Complete elliptic integrals K and E for 1 - m = q (Hastings, error below 2e-5 and 4e-5). */
export function ellip(q: number): [number, number] { const l = Math.log(1 / q); return [1.3862944 + q * (0.1119723 + q * 0.0725296) + (0.5 + q * (0.1213478 + q * 0.0288729)) * l, 1 + q * (0.4630151 + q * 0.1077812) + q * (0.2452727 + q * 0.0412496) * l]; }
/** Velocity along and away from the axis at (x, r) made by a ring; its core is smoothed over `a`. */
export function loopVelocity(o: Ring, x: number, r: number, out: [number, number] = [0, 0]): [number, number] {
  const R = o.r, z = x - o.x, p = Math.max(r, 1e-5), S = (R + p) ** 2 + z * z + o.a * o.a, d = (R - p) ** 2 + z * z + o.a * o.a, [K, E] = ellip(d / S), k = o.g / (2 * Math.PI * Math.sqrt(S)); out[0] = k * (K + ((R * R - p * p - z * z) / d) * E); out[1] = ((k * z) / p) * (-K + ((R * R + p * p + z * z) / d) * E); return out;
}
/** Speed of a single ring (Kelvin, solid core). */
export const selfSpeed = (o: Ring): number => (o.g / (4 * Math.PI * o.r)) * (Math.log((8 * o.r) / o.a) - 0.25);
/** One midpoint step for all rings. */
export function advanceRings(s: Ring[], dt: number): void {
  const f = (q: Ring[]) => q.map((o, i) => { let u = selfSpeed(o), v = 0; q.forEach((b, j) => { if (i === j) return; const w = loopVelocity(b, o.x, o.r); u += w[0]; v += w[1]; }); return [u, v]; }), a = f(s), m = s.map((o, i) => ({ ...o, x: o.x + (a[i][0] * dt) / 2, r: Math.max(0.005, o.r + (a[i][1] * dt) / 2) })), b = f(m);
  s.forEach((o, i) => { const r0 = o.r; o.x += b[i][0] * dt; o.r = Math.max(0.005, o.r + b[i][1] * dt); o.a *= Math.sqrt(r0 / o.r); }); // the core keeps its volume
}
/** Impulse of the rings (per density): stays constant without friction. */
export const impulse = (s: Ring[]): number => s.reduce((a, o) => a + Math.PI * o.g * o.r * o.r, 0);
