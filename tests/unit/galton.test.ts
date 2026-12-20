import { describe, expect, it } from 'vitest';
import { bins, mean, spread, walk } from '../../src/science/galton';
describe('Galton board', () => {
  it('gives Pascal’s triangle for a fair board', () => { expect(bins(4, 0.5).map((x) => x * 16)).toEqual([1, 4, 6, 4, 1]); });
  it('has mean np and variance np(1 − p)', () => { const q = bins(16, 0.3); expect(q.reduce((a, b) => a + b)).toBeCloseTo(1, 12); expect(mean(q)).toBeCloseTo(4.8, 10); expect(spread(q) ** 2).toBeCloseTo(3.36, 10); });
  it('keeps the mean and widens when the balls are stubborn', () => { const q = bins(16, 0.5, 0.6); expect(q.reduce((a, b) => a + b)).toBeCloseTo(1, 12); expect(mean(q)).toBeCloseTo(8, 10); expect(spread(q)).toBeGreaterThan(3); const e = bins(16, 0.5, 1); expect(e[0]).toBeCloseTo(0.5); expect(e[16]).toBeCloseTo(0.5); });
  it('agrees with many walks', () => { let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), n = 40000, h = new Array(17).fill(0); for (let i = 0; i < n; i++) h[walk(16, 0.4, 0.3, rnd).filter(Boolean).length]++; bins(16, 0.4, 0.3).forEach((p, k) => expect(Math.abs(h[k] / n - p)).toBeLessThan(0.01)); });
});
