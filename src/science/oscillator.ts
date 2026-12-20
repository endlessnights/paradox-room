/** Quantum harmonic oscillator in natural units: x in sqrt(hbar / m w), energy in hbar w. States are lists of amplitudes c[n]. */
export interface Fock { re: Float64Array; im: Float64Array }
export const LEVELS = 44;
const empty = (): Fock => ({ re: new Float64Array(LEVELS), im: new Float64Array(LEVELS) });

/** Energy eigenfunctions 0 .. n-1 at x (stable recurrence). */
export function hermite(x: number, n: number, out = new Float64Array(n)): Float64Array {
  out[0] = Math.PI ** -0.25 * Math.exp((-x * x) / 2); if (n > 1) out[1] = Math.SQRT2 * x * out[0]; for (let k = 2; k < n; k++) out[k] = Math.sqrt(2 / k) * x * out[k - 1] - Math.sqrt((k - 1) / k) * out[k - 2]; return out;
}
export function normalise(s: Fock): Fock { let p = 0; for (let i = 0; i < LEVELS; i++) p += s.re[i] ** 2 + s.im[i] ** 2; const k = p > 0 ? 1 / Math.sqrt(p) : 0; for (let i = 0; i < LEVELS; i++) { s.re[i] *= k; s.im[i] *= k; } return s; }
export function number(n: number): Fock { const s = empty(); s.re[Math.min(LEVELS - 1, Math.max(0, Math.round(n)))] = 1; return s; }
/** Two neighbouring states with equal weights. */
export function pair(n: number): Fock { const s = number(n); s.re[Math.min(LEVELS - 1, Math.round(n) + 1)] = 1; return normalise(s); }
/** Gaussian displaced to x0 whose width is `width` times that of the ground state (1 gives a coherent state). */
export function gaussian(x0: number, width = 1): Fock {
  const s = empty(), h = new Float64Array(LEVELS), N = 900, R = 13; for (let i = 0; i < N; i++) { const x = -R + (2 * R * (i + 0.5)) / N, g = Math.exp(-((x - x0) ** 2) / (2 * width * width)); hermite(x, LEVELS, h); for (let n = 0; n < LEVELS; n++) s.re[n] += g * h[n]; } return normalise(s);
}
/** Superposition of two coherent states on opposite sides. */
export function twoPlaces(x0: number): Fock { const a = gaussian(x0), s = empty(); for (let n = 0; n < LEVELS; n += 2) s.re[n] = a.re[n]; return normalise(s); }
export const meanEnergy = (s: Fock): number => { let e = 0; for (let n = 0; n < LEVELS; n++) e += (n + 0.5) * (s.re[n] ** 2 + s.im[n] ** 2); return e; };
/** Amplitude at x after the phase angle `wt`. `h` may hold hermite(x). */
export function amplitude(s: Fock, x: number, wt: number, h = hermite(x, LEVELS)): [number, number] { let a = 0, b = 0; for (let n = 0; n < LEVELS; n++) { if (!s.re[n] && !s.im[n]) continue; const p = -(n + 0.5) * wt, c = Math.cos(p), q = Math.sin(p); a += h[n] * (s.re[n] * c - s.im[n] * q); b += h[n] * (s.re[n] * q + s.im[n] * c); } return [a, b]; }
/** Mean position and momentum at phase `wt`; both follow the classical pendulum exactly. */
export function means(s: Fock, wt: number): [number, number] { let a = 0, b = 0; for (let n = 0; n < LEVELS - 1; n++) { const k = Math.sqrt(n + 1); a += k * (s.re[n] * s.re[n + 1] + s.im[n] * s.im[n + 1]); b += k * (s.re[n] * s.im[n + 1] - s.im[n] * s.re[n + 1]); } const x = Math.SQRT2 * a, p = Math.SQRT2 * b; return [x * Math.cos(wt) + p * Math.sin(wt), p * Math.cos(wt) - x * Math.sin(wt)]; }
/**
 * Wigner function on an n x n grid covering -R..R in x (columns) and p (rows). In time it only turns around the centre,
 * and its shadow on the x axis is always |psi|^2.
 */
export function wigner(s: Fock, n: number, R: number): Float32Array {
  const dx = (2 * R) / n, half = dx / 2, M = 4 * n + 1, a = new Float64Array(M), b = new Float64Array(M), h = new Float64Array(LEVELS), out = new Float32Array(n * n); // psi on a grid twice as fine and twice as wide
  for (let i = 0; i < M; i++) { const x = -2 * R + i * half; hermite(x, LEVELS, h); [a[i], b[i]] = amplitude(s, x, 0, h); }
  const K = n, co = new Float64Array(n * (K + 1)), si = new Float64Array(n * (K + 1)); for (let j = 0; j < n; j++) { const p = -R + (j + 0.5) * dx; for (let k = 0; k <= K; k++) { co[j * (K + 1) + k] = Math.cos(2 * p * k * half); si[j * (K + 1) + k] = Math.sin(2 * p * k * half); } }
  const cr = new Float64Array(K + 1), ci = new Float64Array(K + 1);
  for (let i = 0; i < n; i++) {
    const o = n + 2 * i + 1; for (let k = 0; k <= K; k++) { const p = a[o + k] ?? 0, q = b[o + k] ?? 0, u = a[o - k] ?? 0, v = b[o - k] ?? 0, w = k ? 2 : 1; cr[k] = w * (p * u + q * v); ci[k] = w * (p * v - q * u); } // psi*(x+y) psi(x-y); the negative half of y gives the complex conjugate
    for (let j = 0; j < n; j++) { let w = 0; const r = j * (K + 1); for (let k = 0; k <= K; k++) w += cr[k] * co[r + k] - ci[k] * si[r + k]; out[j * n + i] = (w * half) / Math.PI; }
  }
  return out;
}
