import { describe, expect, it } from 'vitest';
import { closure, gearOutline, swing, trochoid, wheelAngle, type Gears } from '../../src/science/roulette';
const speed = (f: (t: number) => number[], t: number) => { const a = f(t - 1e-5), b = f(t + 1e-5); return Math.hypot(b[0] - a[0], b[1] - a[1]) / 2e-5; };
describe('gears and pendulums', () => {
  it('rolls without slipping: the touching point stands still', () => { for (const g of [{ ring: 96, wheel: 36, inner: true }, { ring: 60, wheel: 25, inner: false }] as Gears[]) for (const t0 of [0.3, 2]) { const a = t0 + (g.inner ? 0 : Math.PI), o = a - wheelAngle(g, t0), c = g.inner ? g.ring - g.wheel : g.ring + g.wheel; const p = (t: number) => [c * Math.cos(t) + g.wheel * Math.cos(wheelAngle(g, t) + o), c * Math.sin(t) + g.wheel * Math.sin(wheelAngle(g, t) + o)]; expect(speed(p, t0)).toBeLessThan(1e-4 * g.ring); } });
  it('closes after the predicted number of rounds and not earlier', () => { const g: Gears = { ring: 96, wheel: 36, inner: true }, c = closure(g), p = trochoid(g, 20, 0); expect(c).toEqual({ rounds: 3, petals: 8 }); const q = trochoid(g, 20, c.rounds * 2 * Math.PI); expect(Math.hypot(q[0] - p[0], q[1] - p[1])).toBeLessThan(1e-9); const r = trochoid(g, 20, 2 * Math.PI); expect(Math.hypot(r[0] - p[0], r[1] - p[1])).toBeGreaterThan(1); });
  it('draws a straight line when the wheel is half the ring (Tusi couple)', () => { for (let t = 0; t < 6; t += 0.37) expect(Math.abs(trochoid({ ring: 80, wheel: 40, inner: true }, 40, t)[1])).toBeLessThan(1e-9); });
  it('makes as many teeth as asked', () => { const o = gearOutline(24, 1, 0.1), r = o.map((p) => Math.hypot(...p)); let n = 0; r.forEach((x, i) => { if (x > r[(i + 1) % r.length] && x >= r[(i + r.length - 1) % r.length]) n++; }); expect(n).toBe(24); });
  it('damps a swing', () => { const s = { f: 2, amp: 1, phase: 0.3, damp: 0.1 }; expect(swing(s, 10 + Math.PI) / swing(s, 10)).toBeCloseTo(Math.exp(-0.1 * Math.PI), 9); });
});
