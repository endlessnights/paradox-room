import { describe, expect, it } from 'vitest';
import { harmonic, legendre } from '../../src/science/harmonics';
const integrate = (f: (t: number, p: number) => number, n = 60) => { let s = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const t = ((i + 0.5) / n) * Math.PI, p = (j / n) * 2 * Math.PI; s += f(t, p) * Math.sin(t) * (Math.PI / n) * ((2 * Math.PI) / n); } return s; };
describe('spherical harmonics', () => {
  it('knows small Legendre functions', () => { expect(legendre(2, 0, 0.4)).toBeCloseTo((3 * 0.16 - 1) / 2, 12); expect(legendre(3, 1, 0.4)).toBeCloseTo(1.5 * Math.sqrt(0.84) * (5 * 0.16 - 1), 12); });
  it('is orthonormal', () => { for (const [a, b] of [[[2, 1], [2, 1]], [[3, -2], [3, -2]], [[4, 0], [4, 0]], [[5, 5], [5, 5]]]) expect(integrate((t, p) => harmonic(a[0], a[1], t, p)[0] * harmonic(b[0], b[1], t, p)[0])).toBeCloseTo(1, 2); for (const [a, b] of [[[2, 1], [2, -1]], [[3, 0], [5, 0]], [[4, 2], [2, 2]]]) expect(integrate((t, p) => harmonic(a[0], a[1], t, p)[0] * harmonic(b[0], b[1], t, p)[0])).toBeCloseTo(0, 2); });
  it('has matching slopes and the eigenvalue l(l+1)', () => { for (const [l, m] of [[3, 2], [4, -3], [2, 0]]) { const h = 1e-5, q = harmonic(l, m, 1.1, 0.7); expect(q[1]).toBeCloseTo((harmonic(l, m, 1.1 + h, 0.7)[0] - harmonic(l, m, 1.1 - h, 0.7)[0]) / 2 / h, 6); expect(q[2]).toBeCloseTo((harmonic(l, m, 1.1, 0.7 + h)[0] - harmonic(l, m, 1.1, 0.7 - h)[0]) / 2 / h / Math.sin(1.1), 6); expect(integrate((t, p) => { const g = harmonic(l, m, t, p); return g[1] ** 2 + g[2] ** 2; })).toBeCloseTo(l * (l + 1), 0); } });
});
