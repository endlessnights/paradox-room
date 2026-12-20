/** Sums of plane waves with N-fold symmetry and their diffraction pictures. Pure maths. */
import { fft2 } from './epicycles';
export type P2 = [number, number];
/** Unit wave vectors; `N` is the symmetry of the picture. Even N needs only N/2 waves, odd N gives 2N-fold spots. */
export const waves = (N: number): P2[] => { const n = N % 2 ? N : N / 2; return Array.from({ length: n }, (_, j) => { const a = (2 * Math.PI * j) / N; return [Math.cos(a), Math.sin(a)]; }); };
export const height = (w: P2[], ph: number[], x: number, y: number): number => { let s = 0; for (let j = 0; j < w.length; j++) s += Math.cos(w[j][0] * x + w[j][1] * y + ph[j]); return s / w.length; };
/** Turning by this angle leaves the statistics of the pattern unchanged. */
export const symmetry = (N: number): number => (N % 2 ? 2 * N : N);
/** True for the only symmetries a periodic pattern can have. */
export const crystalline = (N: number): boolean => [2, 3, 4, 6].includes(N) || symmetry(N) === 6;
/**
 * Brightness of the diffraction spots of "atoms" that sit where the waves add up above `level` (below zero: the smooth sum itself).
 * The picture is n by n, `k` unit wave vectors reach from the middle to the edge; values 0..1, logarithmic.
 */
export function diffraction(N: number, ph: number[], level: number, n = 256, k = 2.6): Float32Array {
  const w = waves(N), re = new Float64Array(n * n), im = new Float64Array(n * n), s = Math.PI / k;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i - n / 2) * s, y = (j - n / 2) * s, h = height(w, ph, x, y), r = Math.hypot(i - n / 2, j - n / 2) / (n / 2), win = r < 1 ? Math.cos((r * Math.PI) / 2) ** 2 : 0, v = level < 0 ? h : 1 / (1 + Math.exp((level - h) * 14)); re[j * n + i] = v * win; }
  fft2(re, im, n); const out = new Float32Array(n * n); let top = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = ((j + n / 2) % n) * n + ((i + n / 2) % n), e = re[q] ** 2 + im[q] ** 2; out[j * n + i] = e; if (Math.hypot(i - n / 2, j - n / 2) > 6 && e > top) top = e; }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(1, 1 + Math.log10(out[i] / top + 1e-12) / 3.2)); return out;
}
