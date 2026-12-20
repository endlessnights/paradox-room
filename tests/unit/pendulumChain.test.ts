import { describe, expect, it } from 'vitest';
import { PendulumChain } from '../../src/science/pendulumChain';

describe('pendulum chain', () => {
  it('a single small swing has the period 2 pi sqrt(l / g)', () => {
    const p = new PendulumChain(1, [1], [1]), s = Float64Array.from([0.001, 0]), h = 1e-4; let t = 0, prev = s[0]; const cross: number[] = [];
    while (cross.length < 3) { prev = s[0]; p.step(s, h); t += h; if (prev > 0 !== s[0] > 0) cross.push(t - h * (s[0] / (s[0] - prev))); }
    expect(cross[2] - cross[0]).toBeCloseTo(2 * Math.PI / Math.sqrt(9.81), 5);
  });
  it.each([2, 3, 5])('%i links conserve energy without friction', (n) => {
    const p = new PendulumChain(n, [1, 0.8, 0.6, 0.5, 0.4], [0.6, 0.5, 0.4, 0.3, 0.3]), s = new Float64Array(2 * n); for (let i = 0; i < n; i++) s[i] = 2 + 0.3 * i;
    const e0 = p.energy(s); for (let i = 0; i < 9600; i++) p.step(s, 1 / 1920); expect(Math.abs((p.energy(s) - e0) / (e0 - p.floorEnergy))).toBeLessThan(1e-5);
  });
  it('matches the textbook accelerations of the double pendulum', () => {
    const [m1, m2, l1, l2, g, a, b, u, v] = [1.3, 0.7, 0.9, 0.6, 9.81, 0.7, -1.1, 1.4, -2.2], p = new PendulumChain(2, [m1, m2], [l1, l2]), out = new Float64Array(4); p.derive(Float64Array.from([a, b, u, v]), out);
    const D = 2 * m1 + m2 - m2 * Math.cos(2 * a - 2 * b);
    expect(out[2]).toBeCloseTo((-g * (2 * m1 + m2) * Math.sin(a) - m2 * g * Math.sin(a - 2 * b) - 2 * Math.sin(a - b) * m2 * (v * v * l2 + u * u * l1 * Math.cos(a - b))) / (l1 * D), 10);
    expect(out[3]).toBeCloseTo((2 * Math.sin(a - b) * (u * u * l1 * (m1 + m2) + g * (m1 + m2) * Math.cos(a) + v * v * l2 * m2 * Math.cos(a - b))) / (l2 * D), 10);
  });
  it('friction only takes energy away', () => {
    const p = new PendulumChain(2, [1, 1], [0.5, 0.5]); p.damp = 0.02; const s = Float64Array.from([2.5, 2, 0, 0]); let e = p.energy(s);
    for (let k = 0; k < 40; k++) { for (let i = 0; i < 200; i++) p.step(s, 1 / 1000); const q = p.energy(s); expect(q).toBeLessThan(e + 1e-9); e = q; }
  });
  it('a difference of 1e-9 grows to order one', () => {
    const p = new PendulumChain(2, [1, 1], [0.6, 0.6]), a = Float64Array.from([2.4, 2.6, 0, 0]), b = Float64Array.from([2.4 + 1e-9, 2.6, 0, 0]); let t = 0;
    while (Math.abs(a[1] - b[1]) < 1 && t < 60) { p.step(a, 1 / 1000); p.step(b, 1 / 1000); t += 1 / 1000; } expect(t).toBeGreaterThan(2); expect(t).toBeLessThan(40);
  });
  it('a held bob follows the hand', () => {
    const p = new PendulumChain(3, [1, 1, 1], [0.4, 0.4, 0.4]); p.hold = 2; p.holdK = 400; p.holdC = 30; p.hx = 0.7; p.hy = -0.3; p.damp = 0.02; const s = Float64Array.from([0.1, 0.2, 0.1, 0, 0, 0]), q: number[] = []; for (let i = 0; i < 8000; i++) p.step(s, 1 / 1000); p.positions(s, q); expect(Math.hypot(q[4] - 0.7, q[5] + 0.3)).toBeLessThan(0.05);
  });
});
