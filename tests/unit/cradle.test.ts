import { describe, expect, it } from 'vitest';
import { Cradle } from '../../src/science/cradle';

const lift = (k: number, n = 5) => { const c = new Cradle(n, 0.05, 0.6); for (let i = 0; i < k; i++) c.a[i] = -0.6; return c; };
const untilHit = (c: Cradle) => { let t = 0; while (!c.hits.length && t < 3) { c.step(1 / 1000); t += 1e-3; } for (let i = 0; i < 120; i++) c.step(1 / 1000); };
describe('Newton cradle', () => {
  it.each([1, 2, 3, 4])('%i balls in, as many out', (k) => { const c = lift(k); untilHit(c); for (let i = 0; i < 5; i++) if (i >= 5 - k) expect(c.v[i]).toBeGreaterThan(0.8); else expect(Math.abs(c.v[i])).toBeLessThan(0.05); });
  it('keeps its energy over a minute when perfectly elastic', () => { const c = lift(2), e = c.energy(); for (let i = 0; i < 60000; i++) c.step(1 / 1000); expect(Math.abs(c.energy() / e - 1)).toBeLessThan(0.002); });
  it('a soft collision makes all balls swing together in the end', () => { const c = lift(1); c.e = 0.6; for (let i = 0; i < 40000; i++) c.step(1 / 1000); const r = Math.max(...c.a) - Math.min(...c.a); expect(r).toBeLessThan(0.02); expect(Math.max(...c.a.map(Math.abs))).toBeLessThan(0.2); });
  it('a heavy ball keeps moving after it hits a light one', () => { const c = lift(1, 2); c.m[0] = 4; let t = 0; while (!c.hits.length && t++ < 3000) c.step(1 / 1000); const u = c.hits[0].speed / 0.6; expect(c.v[0]).toBeCloseTo((3 / 5) * u, 2); expect(c.v[1]).toBeCloseTo((8 / 5) * u, 2); });
  it('balls never pass through each other', () => { const c = lift(3, 7); c.m.set([1, 3, 1, 2, 1, 1, 4]); c.e = 0.95; for (let i = 0; i < 20000; i++) { c.step(1 / 600); for (let k = 0; k < 6; k++) expect(c.x(k + 1) - c.x(k)).toBeGreaterThan(0.09); } });
});
