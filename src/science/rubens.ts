/** Sound in a gas-filled tube of length L with a loudspeaker at x = 0 and a rigid piston at x = L. */
export const PROPANE = 257;
/** Pressure amplitude along the tube for a driver of unit strength at frequency f; `q` = loss per radian (0.01 = sharp). Returns [real, imaginary]. */
export function tubePressure(x: number, f: number, L: number, c = PROPANE, q = 0.012): [number, number] {
  const k = (2 * Math.PI * f) / c, a = k * (L - x), b = -k * q * (L - x), A = k * L, B = -k * q * L; // cos(a + ib) / sin(A + iB)
  const cr = Math.cos(a) * Math.cosh(b), ci = -Math.sin(a) * Math.sinh(b), sr = Math.sin(A) * Math.cosh(B), si = Math.cos(A) * Math.sinh(B), d = sr * sr + si * si; return [(cr * sr + ci * si) / d, (ci * sr - cr * si) / d];
}
export const tubeResonance = (n: number, L: number, c = PROPANE): number => (n * c) / (2 * L);
/** Mean gas flow through a small hole while the pressure swings with relative amplitude a around its mean (orifice law, gas sucked back counts as negative). */
export function meanFlow(a: number): number { let s = 0; const n = 48; for (let i = 0; i < n; i++) { const p = 1 + a * Math.cos(((i + 0.5) / n) * 2 * Math.PI); s += Math.sign(p) * Math.sqrt(Math.abs(p)); } return s / n; }
