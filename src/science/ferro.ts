/**
 * Spikes on a magnetic liquid (normal-field or Rosensweig instability).
 * The pattern follows the Swift-Hohenberg equation  u_t = e u - (1 + lap)^2 u + g u^2 - u^3,  whose hexagons appear
 * suddenly and vanish later than they appeared, as on the real liquid. `e` is (B / Bc)^2 - 1.
 */
export const QUAD = 1.4;
/** Strongest drive of the model; beyond it the equation would leave the hexagons. */
export const TOP = 0.22;
/** Spacing of the first spikes in metres: 2 pi sqrt(sigma / (rho g)). */
export const criticalLength = (sigma: number, rho: number, g = 9.81): number => 2 * Math.PI * Math.sqrt(sigma / (rho * g));
/** Critical magnetisation in A/m (Cowley and Rosensweig 1967) for relative permeability mu. */
export const criticalMagnetisation = (sigma: number, rho: number, mu: number, g = 9.81): number => Math.sqrt((2 / (4e-7 * Math.PI)) * (1 + 1 / mu) * Math.sqrt(rho * g * sigma));
/** Amplitude of a steady hexagonal pattern u = A * sum of 2 cos(k r) over three directions; null where none exists. */
export function hexAmplitude(e: number, g = QUAD): number | null { const d = g * g + 15 * e; return d < 0 ? null : (g + Math.sqrt(d)) / 15; }
/** Rate of change of the amplitude of the hexagons. */
export const hexRate = (A: number, e: number, g = QUAD): number => e * A + 2 * g * A * A - 15 * A ** 3;
/** Lowest e at which existing spikes survive. */
export const foldPoint = (g = QUAD): number => (-g * g) / 15;
/** Saturating drive used by the exhibit: far above the threshold the liquid magnetises no further. */
export const drive = (b: number): number => { const e = b * b - 1; return e > 0 ? TOP * Math.tanh(e / TOP) : Math.max(-1, e); };
/** Height of the spikes relative to the tallest ones, for a field b = B / Bc above the survival point. */
export const tallness = (b: number): number => Math.sqrt(Math.min(1, Math.max(0.02, (b * b - 0.7) / 3.2)));
/** One explicit step on a periodic n x n grid with spacing dx, as on the graphics card. */
export function step(u: Float64Array, n: number, e: number, dx: number, dt: number, g = QUAD): void {
  const w = new Float64Array(n * n), at = (a: Float64Array, i: number, j: number) => a[((j + n) % n) * n + ((i + n) % n)], lap = (a: Float64Array, i: number, j: number) => (at(a, i + 1, j) + at(a, i - 1, j) + at(a, i, j + 1) + at(a, i, j - 1) - 4 * at(a, i, j)) / (dx * dx);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) w[j * n + i] = at(u, i, j) + lap(u, i, j);
  const d = new Float64Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = u[j * n + i]; d[j * n + i] = e * v - w[j * n + i] - lap(w, i, j) + g * v * v - v ** 3; } for (let i = 0; i < n * n; i++) u[i] += dt * d[i];
}
