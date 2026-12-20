import { describe, expect, it } from 'vitest';
import { FFT, fresnel, makeMask, slitFar, toHalf } from '../../src/science/diffraction';

const row = (p: Float32Array, n: number, j = n / 2) => p.subarray(j * n, (j + 1) * n);
describe('diffraction', () => {
  it('FFT finds a single frequency', () => { const n = 64, re = new Float64Array(n), im = new Float64Array(n); for (let i = 0; i < n; i++) re[i] = Math.cos((2 * Math.PI * 5 * i) / n); new FFT(n).run(re, im); expect(re[5]).toBeCloseTo(32, 9); expect(re[59]).toBeCloseTo(32, 9); expect(Math.abs(re[7])).toBeLessThan(1e-9); });
  it('square far field is sinc squared', () => {
    const N = 128, M = 128, a = 0.1, z = 2, win = 60, p = fresnel(makeMask('square', a, 0.3, N), z, 633, win, M), r = row(p, M), c = Math.max(...r); for (let i = 0; i < M; i += 3) { const x = (i - (M - 1) / 2) * (win / M); expect(r[i] / c).toBeCloseTo(slitFar(a, x, z, 633), 1); }
  });
  it('double slit fringes have the spacing λz/d', () => {
    const N = 256, M = 256, d = 0.5, z = 3, win = 12, r = row(fresnel(makeMask('double', 0.1, d, N), z, 600, win, M), M), peaks: number[] = []; for (let i = 1; i < M - 1; i++) if (r[i] > r[i - 1] && r[i] >= r[i + 1] && r[i] > 0.3 * Math.max(...r)) peaks.push((i * win) / M);
    const gaps = peaks.slice(1).map((v, i) => v - peaks[i]); expect(Math.abs(gaps.reduce((s, v) => s + v, 0) / gaps.length - (600e-6 * 3000) / d)).toBeLessThan(0.08);
  });
  it('round hole: first dark ring at 1.22 λz/D', () => { const M = 256, win = 30, r = row(fresnel(makeMask('circle', 0.2, 1, 128), 2, 550, win, M), M); let i = M / 2; while (r[i + 1] < r[i]) i++; expect(((i - M / 2 + 0.5) * win) / M).toBeCloseTo((1.22 * 550e-6 * 2000) / 0.2, 0); });
  it('a disc has a bright spot in the middle of its shadow (Arago)', () => { const M = 128, p = fresnel(makeMask('disc', 1, 1, 256), 0.3, 633, 1.2, M), r = row(p, M); expect(r[M / 2]).toBeGreaterThan(0.6); expect(r[M / 2]).toBeGreaterThan(4 * r[Math.round(M * 0.3)]); });
  it('energy is conserved', () => { const m = makeMask('circle', 0.5, 1, 128), win = 7, M = 256; let a = 0, b = 0; for (const v of m.data) a += v * v * (m.size / 128) ** 2; for (const v of fresnel(m, 0.4, 633, win, M)) b += v * (win / M) ** 2; expect(b / a).toBeGreaterThan(0.95); expect(b / a).toBeLessThan(1.02); });
  it('half floats', () => { expect(toHalf(1)).toBe(0x3c00); expect(toHalf(0.5)).toBe(0x3800); expect(toHalf(0)).toBe(0); });
});
