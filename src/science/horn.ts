/** Torricelli's trumpet y = 1/x from x = 1 to x = L, lengths in units of the mouth radius. Pure maths. */
const { PI, sqrt, asinh } = Math;
export const volume = (L: number): number => PI * (1 - 1 / L);
/** Closed form of 2π ∫ √(1 + x⁻⁴)/x dx. */
export const area = (L: number): number => { const F = (x: number) => 0.5 * (asinh(x * x) - sqrt(1 + x ** -4)); return 2 * PI * (F(L) - F(1)); };
/** Paint needed for a coat of constant thickness d on the outside, up to L. */
export const coat = (L: number, d: number): number => area(L) * d;
/** Length at which the horn has become as narrow as the given thickness. */
export const clogged = (d: number): number => 1 / d;
/** Length needed to reach a given area. */
export const lengthFor = (a: number): number => { let lo = 0, hi = 700; for (let i = 0; i < 90; i++) { const m = (lo + hi) / 2; if (area(Math.exp(m)) < a) lo = m; else hi = m; } return Math.exp(lo); };
