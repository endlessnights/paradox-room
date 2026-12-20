/** Surface tension: liquids in thin tubes and soap films between rings. SI units. */
export const LIQUIDS = { water: { gamma: 0.0728, rho: 998, theta: 20 }, spirit: { gamma: 0.0223, rho: 789, theta: 0 }, mercury: { gamma: 0.486, rho: 13534, theta: 140 } } as const;
/** Jurin's law: height of the column, negative when the liquid does not wet the wall. */
export const jurin = (gamma: number, thetaDeg: number, rho: number, g: number, r: number): number => (2 * gamma * Math.cos((thetaDeg * Math.PI) / 180)) / (rho * g * r);
/** Largest distance of two equal rings that a soap film can bridge, in ring radii. */
export const CRITICAL_GAP = 1.32549;
/** Neck radius of the stable film between rings of radius R at distance h, or 0 if none exists. */
export function neck(h: number, R: number): number { if (h / R > CRITICAL_GAP) return 0; let lo = R * 0.5525, hi = R; for (let i = 0; i < 60; i++) { const a = (lo + hi) / 2; if (a * Math.cosh(h / (2 * a)) > R) hi = a; else lo = a; } return (lo + hi) / 2; }
/** Film of revolution r(z) between two fixed rings; moves towards less area. Returns the smallest radius. */
export function relaxFilm(r: Float64Array, v: Float64Array, h: number, dt: number, stiff: number, drag: number): number {
  const n = r.length - 1, dz = h / n; let m = 9; for (let i = 1; i < n; i++) { const p = (r[i + 1] - r[i - 1]) / (2 * dz), q = (r[i + 1] - 2 * r[i] + r[i - 1]) / (dz * dz), s = 1 + p * p; v[i] += dt * (stiff * (q / s - 1 / Math.max(r[i], 1e-3)) - drag * v[i]); } for (let i = 1; i < n; i++) { r[i] = Math.max(0.0005, r[i] + dt * v[i]); m = Math.min(m, r[i]); } return m;
}
