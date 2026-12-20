import { describe, expect, it } from 'vitest';
import { order, period, swing, waveLength } from '../../src/science/pendulumWave';
import { harmonic, String1D, stringSpeed } from '../../src/science/string1d';

describe('pendulum row', () => {
  it('every pendulum comes home after one cycle', () => { for (let n = 0; n < 23; n++) { const T = period(waveLength(n, 24, 60), 1e-6); expect((60 / T) % 1 < 1e-6 || (60 / T) % 1 > 1 - 1e-6).toBe(true); } });
  it('period at large swing: 90 degrees is 18 percent slower', () => { expect(period(1, Math.PI / 2) / period(1, 1e-6)).toBeCloseTo(1.1803, 3); });
  it('integrator keeps the period', () => { const s = new Float64Array([0.6, 0]), h = 1 / 120, T = period(1, 0.6); for (let t = 0; t < Math.round(T / h); t++) swing(s, 0, 9.81, 0, T / Math.round(T / h)); expect(s[0]).toBeCloseTo(0.6, 4); });
  it('order parameter', () => { expect(order([0, 0, 0])).toBeCloseTo(1); expect(order([0, Math.PI, 0, Math.PI])).toBeCloseTo(0); expect(order([0, Math.PI, 0, Math.PI], 2)).toBeCloseTo(1); });
});
describe('string', () => {
  const pulse = (end: 'fixed' | 'free') => { const s = new String1D(240, 2.4); s.loss = 0; s.fine = 0; s.end = end; const c = 2; for (let i = 0; i <= 240; i++) { const x = (i * 0.01 - 1.2) / 0.1; s.y[i] = Math.exp(-x * x); s.v[i] = ((2 * x) / 0.1) * c * s.y[i]; } s.y[0] = 0; for (let k = 0; k < 1200; k++) s.step(1 / 1000, c); return s; };
  it('a pulse returns upside down from a fixed end and upright from a free one', () => { const a = pulse('fixed').y, b = pulse('free').y; expect(Math.min(...a)).toBeLessThan(-0.9); expect(a.indexOf(Math.min(...a))).toBeGreaterThan(115); expect(Math.max(...b)).toBeGreaterThan(0.9); });
  it('rings at c / 2L', () => { const s = new String1D(120, 1); s.loss = 0; s.fine = 0; for (let i = 0; i <= 120; i++) s.y[i] = Math.sin((Math.PI * i) / 120); let t = 0, last = s.y[60], cross = 0; while (cross < 2) { s.step(1e-3, 1); t += 1e-3; if (last * s.y[60] < 0) cross++; last = s.y[60]; } expect(t).toBeCloseTo(1.5, 1); expect(harmonic(1, stringSpeed(100, 0.01), 0.5)).toBe(100); });
});
