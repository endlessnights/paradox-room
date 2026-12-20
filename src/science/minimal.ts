/** Minimal surfaces with their associate families, and the soap film between two rings. Pure maths. */
export type P3 = [number, number, number];
const { sin, cos, sinh, cosh, log, atan2, hypot } = Math;
/** θ = 0 helicoid, θ = π/2 catenoid; in between the bending keeps all lengths. */
export const helicat = (u: number, v: number, th: number): P3 => { const c = cos(th), s = sin(th); return [c * sinh(v) * sin(u) + s * cosh(v) * cos(u), -c * sinh(v) * cos(u) + s * cosh(v) * sin(u), c * u + s * v]; };
/** Enneper's surface with n + 1 waves; z = r e^{ia}. */
export const enneper = (r: number, a: number, th: number, n = 1): P3 => { const q = 2 * n + 1, A = r ** q / q; return [r * cos(a + th) - A * cos(q * a + th), -r * sin(a + th) - A * sin(q * a + th), ((2 * r ** (n + 1)) / (n + 1)) * cos((n + 1) * a + th)]; };
/** Scherk's surface e^z = cos y / cos x for θ = 0, his tower for θ = π/2; parameter in the unit disc. */
export function scherk(r: number, a: number, th: number): P3 {
  const x = r * cos(a), y = r * sin(a), mix = (p: number, q: number) => p * cos(th) - q * sin(th); // Re(e^{iθ}(p + iq))
  const at = (p: number, q: number): [number, number] => { const d = hypot(1 - p, q), s = hypot(1 + p, q); return [0.5 * log(s / d), 0.5 * (atan2(q, 1 + p) + atan2(q, 1 - p))]; }; // artanh
  const [hr, hi] = at(x, y), [kr, ki] = at(-y, x), p = x * x - y * y, q = 2 * x * y, [lr, li] = at(p, q);
  return [mix(2 * ki, -2 * kr), mix(-2 * hi, 2 * hr), mix(2 * lr, 2 * li)]; // 2 atan z = −2i artanh iz, 2i artanh z, 2 artanh z²
}
/** Rings of radius R at ±h: neck radius of the stable film, or null when no film exists. */
export function neck(R: number, h: number): number | null { const k = h / R; if (k > CRITICAL) return null; if (k < 1e-6) return R; let a = 1; for (let i = 0; i < 80; i++) { const f = a * cosh(k / a) - 1, d = cosh(k / a) - (k / a) * sinh(k / a); if (d <= 1e-9) break; a -= f / d; } return a * R; }
/** Largest half distance over radius. */
export const CRITICAL = 0.6627434;
/** Beyond this half distance two flat discs have less area than the film. */
export const EQUAL = 0.5276974;
export const filmArea = (R: number, h: number): number | null => { const a = neck(R, h); return a === null ? null : Math.PI * a * (2 * h + a * sinh((2 * h) / a)); };
