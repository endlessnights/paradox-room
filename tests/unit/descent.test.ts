import { describe, expect, it } from 'vitest';
import { at, bent, circle, cycloid, cycloidPath, cycloidTime, line, onCycloid, times } from '../../src/science/descent';
const last = (a: number[]) => a[a.length - 1];
describe('curves of descent', () => {
  it('passes through both ends', () => { for (const f of [cycloidPath, line, circle]) { const p = f(2.2, 0.6, 50); expect(p[0][0]).toBeCloseTo(0); expect(p[50][0]).toBeCloseTo(2.2, 6); expect(p[50][1]).toBeCloseTo(-0.6, 6); } });
  it('takes √(2(w² + d²)/(g d)) on the straight ramp', () => { expect(last(times(line(2, 0.5, 400), 9.81))).toBeCloseTo(Math.sqrt((2 * (4 + 0.25)) / (9.81 * 0.5)), 4); });
  it('is fastest on the cycloid', () => { for (const [w, d] of [[2.2, 0.4], [2, 1], [1, 1.5]]) { const T = cycloidTime(w, d, 9.81); expect(last(times(cycloidPath(w, d, 4000), 9.81))).toBeCloseTo(T, 3); expect(T).toBeLessThan(last(times(circle(w, d, 4000), 9.81))); expect(T).toBeLessThan(last(times(line(w, d, 4000), 9.81))); for (const c of [[0.1, -0.8], [0.4, -1], [0.02, -1.4]]) expect(T).toBeLessThan(last(times(bent(w, d, c as [number, number], 4000), 9.81))); } });
  it('needs the same time to the bottom from everywhere on the cycloid', () => { const R = 0.5, n = 20000, p = Array.from({ length: n + 1 }, (_, i) => onCycloid(R, (Math.PI * i) / n)); for (const k of [0, 5000, 12000, 18000]) expect(last(times(p, 9.81, k))).toBeCloseTo(Math.PI * Math.sqrt(R / 9.81), 2); });
  it('finds the place for a time', () => { const p = line(2, 0.5, 100), t = times(p, 9.81); expect(at(p, t, t[40]).p[0]).toBeCloseTo(0.8, 6); expect(at(p, t, 99).p[0]).toBe(2); expect(cycloid(Math.PI, 2).end).toBeCloseTo(Math.PI, 6); });
});
