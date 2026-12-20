/** Real spherical harmonics with their slopes. Pure maths. */
const { sqrt, sin, cos, PI, abs } = Math;
/** Associated Legendre function without the (−1)^m sign, m ≥ 0. */
export function legendre(l: number, m: number, x: number): number {
  let a = 1; const s = sqrt(Math.max(0, 1 - x * x)); for (let i = 1; i <= m; i++) a *= (2 * i - 1) * s; if (l === m) return a;
  let b = x * (2 * m + 1) * a; for (let n = m + 2; n <= l; n++) { const c = (x * (2 * n - 1) * b - (n + m - 1) * a) / (n - m); a = b; b = c; } return b;
}
export function norm(l: number, m: number): number { const k = abs(m); let f = 1; for (let i = l - k + 1; i <= l + k; i++) f *= i; return sqrt(((2 * l + 1) / (4 * PI) / f) * (m ? 2 : 1)); }
/** Value, slope along θ (from the pole) and slope along φ divided by sin θ. */
export function harmonic(l: number, m: number, th: number, ph: number): [number, number, number] {
  const k = abs(m), x = cos(th), s = Math.max(1e-6, sin(th)), N = norm(l, m), P = legendre(l, k, x), dP = (l * x * P - (l + k) * (l > k ? legendre(l - 1, k, x) : 0)) / s, c = m >= 0 ? cos(k * ph) : sin(k * ph), d = m >= 0 ? -k * sin(k * ph) : k * cos(k * ph); return [N * P * c, N * dP * c, (N * P * d) / s];
}
/** Frequency of a thin elastic skin on a sphere in this mode, in units of wave speed over radius. */
export const pitch = (l: number): number => sqrt(l * (l + 1));
