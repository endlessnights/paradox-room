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
export type State = readonly [n: number, l: number, m: number];
export const sameState = (a: State, b: State | null): boolean => !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
/**
 * Amplitudes of a coherent superposition √(1−share)·ψ_a + √share·ψ_b. Different states are orthogonal, so the sum of squares is the norm.
 * The same state twice is that state itself: adding it to itself only rescales ψ, which normalisation undoes, so all goes to the first.
 */
export function superposition(a: State, b: State | null, share: number): [number, number] { if (!b || sameState(a, b)) return [1, 0]; const w = Math.min(1, Math.max(0, share)); return [Math.sqrt(1 - w), Math.sqrt(w)]; }
/** Seconds one beat takes under the dome, whatever the pair: the true beat lasts femtoseconds and is far too fast to see. */
export const SHOWN_BEAT = 4;
/** How many times the dome slows the beat of levels n1 and n2 down (1 when they do not beat). */
export const slowdown = (n1: number, n2: number): number => { const T = beat(n1, n2); return Number.isFinite(T) ? SHOWN_BEAT / (T * 1e-15) : 1; };

