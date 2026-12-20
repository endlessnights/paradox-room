/** Polarised light as Stokes vectors (I, Q, U, V). Angles in radians, counter-clockwise from the x axis. */
export type Stokes = [number, number, number, number];
/** Real sheet polariser: share of light passed along and across its axis. */
export const PASS = 0.9, BLOCK = 0.0012;

export function polariser(s: Stokes, a: number, k1 = 1, k2 = 0): Stokes {
  const c = Math.cos(2 * a), n = Math.sin(2 * a), p = (k1 + k2) / 2, q = (k1 - k2) / 2, r = Math.sqrt(k1 * k2), [I, Q, U, V] = s;
  return [p * I + q * (c * Q + n * U), q * c * I + (p * c * c + r * n * n) * Q + (p - r) * c * n * U, q * n * I + (p - r) * c * n * Q + (p * n * n + r * c * c) * U, r * V];
}
/** Birefringent plate with its axis at `a` that delays one component by `d` radians. */
export function retarder(s: Stokes, a: number, d: number): Stokes {
  const c = Math.cos(2 * a), n = Math.sin(2 * a), C = Math.cos(d), S = Math.sin(d), [I, Q, U, V] = s;
  return [I, Q * (c * c + n * n * C) + U * c * n * (1 - C) - V * n * S, Q * c * n * (1 - C) + U * (n * n + c * c * C) + V * c * S, Q * n * S - U * c * S + V * C];
}
/**
 * Disc of radius 1 squeezed from above and below (Hertz). Returns sigma_x - sigma_y and 2 tau_xy
 * in units of the stress difference at the centre.
 */
export function squeezedDisc(x: number, y: number): [number, number] {
  const u = 1 - y, v = 1 + y, r1 = (x * x + u * u) ** 2 + 1e-9, r2 = (x * x + v * v) ** 2 + 1e-9;
  return [((u * u * u - u * x * x) / r1 + (v * v * v - v * x * x) / r2) / 2, (u * u * x) / r1 - (v * v * x) / r2];
}
