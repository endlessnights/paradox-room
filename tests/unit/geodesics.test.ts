import { describe, expect, it } from 'vitest';
import { SURFACES, curvature, heading, normal, project, trace, type P3 } from '../../src/science/geodesics';
const go = (id: string, a: number, l: number, h = 0.01) => { const s = SURFACES[id], p = project(s, s.start); return trace(s, p, heading(s, p, a), l, h); };
describe('geodesics', () => {
  it('known curvature: sphere 1/R², pseudosphere -1, torus both signs', () => {
    expect(curvature(SURFACES.sphere, [0.9, 0, 0])).toBeCloseTo(1 / 0.81, 4); expect(curvature(SURFACES.horn, project(SURFACES.horn, [0.4, 0.5, 0.2]))).toBeCloseTo(-1, 3);
    expect(curvature(SURFACES.torus, [1.05, 0, 0])).toBeCloseTo(1 / (0.33 * 1.05), 3); expect(curvature(SURFACES.torus, [0.39, 0, 0])).toBeCloseTo(-1 / (0.33 * 0.39), 3);
  });
  it('on a sphere you come back after one circumference', () => { const L = 2 * Math.PI * 0.9, w = go('sphere', 0.7, L, L / 600), a = w[0], b = w[w.length - 1]; expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(1e-3); });
  it('surfaces of revolution keep the Clairaut constant', () => {
    for (const id of ['torus', 'waist', 'hill', 'horn']) { const w = go(id, 0.5, 0.8, 0.005), m = (i: number) => { const p = w[i], v = [0, 1, 2].map((j) => (w[i + 1][j] - w[i - 1][j]) / 0.01) as P3; return p[2] * v[0] - p[0] * v[2]; }; expect(w.length).toBeGreaterThan(30); expect(m(w.length - 2)).toBeCloseTo(m(1), 3); }
  });
  it('drawing and formula describe the same surface', () => { for (const s of Object.values(SURFACES)) for (const [u, v] of [[0.1, 0.3], [0.6, 0.8]]) { expect(Math.abs(s.f(s.at(u, v)))).toBeLessThan(1e-9); expect(Math.hypot(...normal(s, s.at(u, v)))).toBeCloseTo(1); } });
});
