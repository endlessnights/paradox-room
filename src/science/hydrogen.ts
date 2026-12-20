/** Bound states of hydrogen without spin. Lengths in Bohr radii, energies in electronvolts. */
export const RYDBERG = 13.605693;
export const energy = (n: number): number => -RYDBERG / (n * n);
/** Beat period of two levels, femtoseconds. */
export const beat = (n1: number, n2: number): number => (n1 === n2 ? Infinity : 4.135667696 / Math.abs(energy(n1) - energy(n2)));
const fact = (n: number): number => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
/** Radial function R(r), with the integral of R^2 r^2 equal to 1. */
export function radial(n: number, l: number, r: number): number {
  const x = (2 * r) / n, a = 2 * l + 1, k = n - l - 1; let L0 = 1, L1 = 1 + a - x, L = k === 0 ? L0 : L1; for (let i = 1; i < k; i++) { L = ((2 * i + 1 + a - x) * L1 - (i + a) * L0) / (i + 1); L0 = L1; L1 = L; }
  return Math.sqrt((2 / n) ** 3 * (fact(k) / (2 * n * fact(n + l)))) * Math.exp(-x / 2) * x ** l * L;
}
/** Polar part, normalised so that its square integrated over the sphere together with e^(im phi) is 1. Includes the Condon-Shortley sign. */
export function polar(l: number, m: number, c: number): number {
  const q = Math.abs(m), s = Math.sqrt(Math.max(0, 1 - c * c)); let p = 1; for (let i = 1; i <= q; i++) p *= -(2 * i - 1) * s; let a = p, b = c * (2 * q + 1) * p, v = l === q ? a : b; for (let k = q + 2; k <= l; k++) { v = ((2 * k - 1) * c * b - (k + q - 1) * a) / (k - q); a = b; b = v; }
  return Math.sqrt(((2 * l + 1) / (4 * Math.PI)) * (fact(l - q) / fact(l + q))) * v * (m < 0 && q % 2 ? -1 : 1);
}
export const meanRadius = (n: number, l: number): number => (3 * n * n - l * (l + 1)) / 2;
/** Radius of the ball that holds the given share of the probability. */
export function radiusFor(n: number, l: number, share: number): number { const R = n * n * 5 + 12, N = 3000; let s = 0; for (let i = 0; i < N; i++) { const r = ((i + 0.5) / N) * R, f = radial(n, l, r); s += f * f * r * r * (R / N); if (s >= share) return r; } return R; }
/** Can light be emitted directly between the two states (electric dipole rule)? */
export const dipole = (l1: number, m1: number, l2: number, m2: number): boolean => Math.abs(l1 - l2) === 1 && Math.abs(m1 - m2) <= 1;
