import { describe, expect, it } from 'vitest';
import { DOUBLINGS, FEIGENBAUM, R_INF, diagram, lyapunovLogistic, period, superstable } from '../../src/science/logistic';

describe('logistic map', () => {
  it('cycle lengths 1, 2, 4, 8, then the window of period 3', () => { expect([2.8, 3.2, 3.5, 3.55, 3.835].map((r) => period(r))).toEqual([1, 2, 4, 8, 3]); expect(period(3.9)).toBe(0); });
  it('Lyapunov exponent at r = 4 is ln 2', () => { expect(lyapunovLogistic(3.9999999, 400000)).toBeCloseTo(Math.LN2, 2); expect(lyapunovLogistic(3.2)).toBeLessThan(0); });
  it('superstable parameters give the Feigenbaum ratio', () => { const R = Array.from({ length: 10 }, (_, k) => superstable(k)); expect((R[8] - R[7]) / (R[9] - R[8])).toBeCloseTo(FEIGENBAUM, 3); expect(R[9]).toBeCloseTo(R_INF, 5); });
  it('table of doublings converges to the same ratio', () => { const d = DOUBLINGS; expect((d[5] - d[4]) / (d[6] - d[5])).toBeCloseTo(FEIGENBAUM, 1); for (let k = 0; k < 4; k++) { expect(period(d[k] - 0.002 / 4 ** k, 64, 1e-6, 60000)).toBe(2 ** k); expect(period(d[k] + 0.002 / 4 ** k, 64, 1e-6, 60000)).toBe(2 ** (k + 1)); } });
  it('the diagram puts a fixed point in the right row', () => { const d = diagram({ r0: 2.5, r1: 2.6, x0: 0, x1: 1, w: 4, h: 100, settle: 500, plot: 100 }); const r = 2.5 + (0.5 / 4) * 0.1, y = Math.floor((1 - 1 / r) * 100); expect(d[y * 4]).toBe(1); let n = 0; for (let j = 0; j < 100; j++) if (d[j * 4]) n++; expect(n).toBe(1); });
});
