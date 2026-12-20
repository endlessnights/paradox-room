import { describe, expect, it } from 'vitest';
import { ATTRACTORS, lyapunov, orbit, rk4, type AttractorDef } from '../../src/science/attractors';

const vals = (d: AttractorDef) => d.params.map((p) => p.value);
describe('attractors', () => {
  it('the fixed points of Lorenz stand still', () => { const o = new Float64Array(3), c = Math.sqrt((8 / 3) * 27); ATTRACTORS.lorenz.flow([c, c, 27], [10, 28, 8 / 3], o); for (const v of o) expect(Math.abs(v)).toBeLessThan(1e-12); });
  it('Lorenz has the known Lyapunov exponent 0.906', () => { expect(lyapunov(ATTRACTORS.lorenz.flow, [1, 1, 20], [10, 28, 8 / 3], 0.005, 200000)).toBeCloseTo(0.906, 1); });
  it('Roessler has the known Lyapunov exponent 0.071', () => { expect(lyapunov(ATTRACTORS.rossler.flow, [1, 1, 0], [0.2, 0.2, 5.7], 0.02, 200000)).toBeCloseTo(0.0714, 1); });
  it('below rho = 24.06 Lorenz settles down', () => { const s = Float64Array.from([1, 1, 14]); for (let i = 0; i < 40000; i++) rk4(ATTRACTORS.lorenz.flow, s, [10, 14, 8 / 3], 0.005); expect(s[2]).toBeCloseTo(13, 4); });
  for (const d of Object.values(ATTRACTORS) as AttractorDef[]) it(`${d.id} stays in its box and is chaotic`, () => {
    const { points, n } = orbit(d, vals(d), 20000); expect(n).toBe(20000); const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; for (let i = 0; i < n * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], points[i]); hi[i % 3] = Math.max(hi[i % 3], points[i]); }
    for (let k = 0; k < 3; k++) { expect(lo[k], `${k} lo ${lo} hi ${hi}`).toBeGreaterThan(d.center[k] - d.half[k] * 1.25); expect(hi[k], `${k} lo ${lo} hi ${hi}`).toBeLessThan(d.center[k] + d.half[k] * 1.25); expect(hi[k] - lo[k], `${k} lo ${lo} hi ${hi}`).toBeGreaterThan(d.half[k]); }
    expect(lyapunov(d.flow, d.start, vals(d), d.dt, 60000)).toBeGreaterThan(0.005);
  });
  for (const d of Object.values(ATTRACTORS) as AttractorDef[]) it(`${d.id} never returns NaN at the edges of its sliders`, () => { for (const k of ['min', 'max'] as const) { const { points, n } = orbit(d, d.params.map((p) => p[k]), 3000); for (let i = 0; i < n * 3; i++) expect(Number.isFinite(points[i])).toBe(true); } });
});
