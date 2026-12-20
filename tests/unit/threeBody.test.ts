import { describe, expect, it } from 'vitest';
import { NBody, ORBITS, type Orbit3 } from '../../src/science/threeBody';

const run = (o: Orbit3, t: number, tol = 1e-11) => { const b = new NBody(3, Float64Array.from(o.m)), s = Float64Array.from(o.s); b.tol = tol; const e0 = b.energy(s); for (let i = 0; i < 100; i++) b.advance(s, t / 100, 100000); return { b, s, e0 }; };
const gap = (a: ArrayLike<number>, b: number[]) => Math.max(...b.map((v, i) => Math.abs(v - a[i])));
describe('three bodies', () => {
  it('the figure eight closes after one period', () => { const { s } = run(ORBITS.eight, ORBITS.eight.T); expect(gap(s, ORBITS.eight.s)).toBeLessThan(1e-5); });
  it('the Lagrange triangle turns as a rigid body', () => { const { s } = run(ORBITS.lagrange, ORBITS.lagrange.T); expect(gap(s, ORBITS.lagrange.s)).toBeLessThan(1e-6); });
  for (const [k, lim] of [['butterfly', 0.02], ['moth', 0.05], ['goggles', 0.05], ['yinyang', 0.06], ['dragonfly', 0.06]] as const) it(`the ${k} orbit closes`, () => { const { s } = run(ORBITS[k], ORBITS[k].T!); expect(gap(s, ORBITS[k].s)).toBeLessThan(lim); });
  it('the Pythagorean problem keeps its energy through the close encounters and throws one body out', () => {
    const { b, s, e0 } = run(ORBITS.pythagoras, 70, 1e-12); expect(e0).toBeCloseTo(-(12 / 5 + 15 / 4 + 20 / 3), 12); expect(Math.abs((b.energy(s) - e0) / e0)).toBeLessThan(1e-6);
    const d = (i: number, j: number) => Math.hypot(s[2 * i] - s[2 * j], s[2 * i + 1] - s[2 * j + 1]); expect(d(0, 1)).toBeGreaterThan(5); expect(d(0, 2)).toBeGreaterThan(5); expect(d(1, 2)).toBeLessThan(2); // the lightest body leaves, the other two stay a pair
  });
  it('momentum stays zero', () => { const { b, s } = run(ORBITS.moth, 10); const p = b.momentum(s); expect(Math.hypot(p[0], p[1])).toBeLessThan(1e-9); });
});
