import { describe, expect, it } from 'vitest';
import { MIXES, grayScottStep, steady, type Mix } from '../../src/science/grayScott';

const grow = (m: Mix, steps: number, n = 64) => { let u = new Float64Array(n * n).fill(1), v = new Float64Array(n * n), a = new Float64Array(n * n), b = new Float64Array(n * n); for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const i = (n / 2 + y) * n + n / 2 + x; u[i] = 0.5; v[i] = 0.25 + 0.01 * ((x * 3 + y * 5) % 3); } for (let i = 0; i < steps; i++) { grayScottStep(u, v, n, n, m, a, b); [u, a] = [a, u]; [v, b] = [b, v]; } return { u, v }; };
describe('Gray-Scott', () => {
  it('food alone does nothing', () => { const n = 8, u = new Float64Array(64).fill(1), v = new Float64Array(64), a = new Float64Array(64), b = new Float64Array(64); grayScottStep(u, v, n, n, MIXES.coral, a, b); a.forEach((x) => expect(x).toBeCloseTo(1, 14)); b.forEach((x) => expect(x).toBe(0)); });
  it('uniform steady states are steady', () => { for (const s of steady(MIXES.waves)) { const u = new Float64Array(64).fill(s.u), v = new Float64Array(64).fill(s.v), a = new Float64Array(64), b = new Float64Array(64); grayScottStep(u, v, 8, 8, MIXES.waves, a, b); expect(a[9]).toBeCloseTo(s.u, 12); expect(b[9]).toBeCloseTo(s.v, 12); } expect(steady({ feed: 0.01, kill: 0.07 })).toEqual([]); });
  for (const [k, m] of Object.entries(MIXES)) it(`${k} spreads from a seed and stays bounded`, () => { const { u, v } = grow(m, 2500); const area = v.reduce((s, x) => s + (x > 0.1 ? 1 : 0), 0); expect(area, String(area)).toBeGreaterThan(81); for (let i = 0; i < u.length; i++) { expect(u[i]).toBeGreaterThanOrEqual(0); expect(u[i]).toBeLessThanOrEqual(1.0001); expect(v[i]).toBeLessThan(1); } });
});
