import { describe, expect, it } from 'vitest';
import { wellLevels, WellState } from '../../src/science/schrodinger';

const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let q = Math.imul(s ^ (s >>> 15), 1 | s); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
const integrate = (f: (x: number) => number, a: number, b: number, n = 4000) => { let s = 0; for (let i = 0; i < n; i++) s += f(a + ((b - a) * (i + 0.5)) / n); return (s * (b - a)) / n; };
/** Half width of the picture of the quantum harp, nm. */
const HALF = 1.62;

describe('quantum harp: tails of a finite well', () => {
  const w = 0.87, V = 0.5, levels = wellLevels(w, V, 8), top = levels.length - 1, only = (n: number) => { const re = new Float64Array(levels.length); re[n] = 1; return new WellState(levels, re, new Float64Array(levels.length), w); };
  it('the audited case: the upper level sits just below the top and is mostly off the scale', () => {
    expect(levels.length).toBe(2); expect(levels[top].E).toBeCloseTo(0.499987, 5);
    const [l, r] = only(top).beyond(HALF); expect(l + r).toBeGreaterThan(0.94); expect(l + r).toBeLessThan(0.96); expect(l).toBeCloseTo(r, 10);
    expect(l + r).toBeCloseTo(1 - integrate((x) => levels[top].psi(x) ** 2, -HALF, HALF, 20000), 4);
  });
  it('inside plus both tails is 1 for every level and for a mixture with phases', () => {
    for (let n = 0; n < levels.length; n++) { const s = only(n); expect(integrate((x) => s.density(x), -w / 2, w / 2) + s.outside(-1) + s.outside(1)).toBeCloseTo(1, 5); }
    const m = new WellState(levels, [0.6, 0.48], [0, 0.64], w); expect(integrate((x) => m.density(x), -w / 2, w / 2) + m.outside(-1) + m.outside(1)).toBeCloseTo(1, 5);
    // the cross term makes the two sides differ; the closed form agrees with a direct sum
    const right = integrate((x) => m.density(x), w / 2, w / 2 + 4000, 400000), left = integrate((x) => m.density(x), -w / 2 - 4000, -w / 2, 400000); expect(m.outside(1)).toBeCloseTo(right, 4); expect(m.outside(-1)).toBeCloseTo(left, 4); expect(Math.abs(left - right)).toBeGreaterThan(0.01);
  });
  it('the place of the electron is drawn from the whole distribution, beyond the picture included', () => {
    const s = only(top), r = rng(7), N = 20000; let far = 0, left = 0; for (let i = 0; i < N; i++) { const x = s.sample(r); if (Math.abs(x) > HALF) far++; if (x < 0) left++; } const [pl, pr] = s.beyond(HALF);
    expect(Math.abs(far / N - (pl + pr))).toBeLessThan(4 * Math.sqrt(0.05 * 0.95 / N)); expect(left / N).toBeCloseTo(0.5, 1.5);
    const m = new WellState(levels, [0.6, 0.48], [0, 0.64], w), q = rng(3); let a = 0, b = 0; const lim = 30; for (let i = 0; i < N; i++) { const x = m.sample(q); if (x > w / 2 && x < lim) a++; if (Math.abs(x) <= w / 2) b++; }
    expect(Math.abs(a / N - m.outside(1, 0, lim - w / 2))).toBeLessThan(0.012); expect(Math.abs(b / N - integrate((x) => m.density(x), -w / 2, w / 2))).toBeLessThan(0.012);
  });
  it('hard walls keep the electron inside', () => { const h = wellLevels(1.2, Infinity, 4), s = new WellState(h, [0.5, 0.5, 0.5, 0.5], [0, 0, 0, 0], 1.2), r = rng(1); expect(s.beyond(0.6)).toEqual([0, 0]); for (let i = 0; i < 2000; i++) expect(Math.abs(s.sample(r))).toBeLessThanOrEqual(0.6); });
});
