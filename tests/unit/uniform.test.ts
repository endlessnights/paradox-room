import { describe, expect, it } from 'vitest';
import { ARCHIMEDES, PLATO, dual, group, midradius, solid, weightsOf } from '../../src/science/uniform';

const V = [4, 8, 6, 20, 12, 12, 12, 24, 24, 24, 48, 24, 30, 60, 60, 60, 120, 60], E = [6, 12, 12, 30, 30, 18, 24, 36, 36, 48, 72, 60, 60, 90, 90, 120, 180, 150], F = [4, 6, 8, 12, 20, 8, 14, 14, 14, 26, 26, 38, 32, 32, 32, 62, 62, 92];
describe('uniform polyhedra', () => {
  it('finds mirror groups of order 24, 48 and 120', () => { expect((['T', 'O', 'I'] as const).map((f) => group(f).els.length)).toEqual([24, 48, 120]); });
  it('builds the 18 convex ones with the known numbers and equal edges', () => {
    [...PLATO, ...ARCHIMEDES].forEach((e, i) => {
      const s = solid(e.family, weightsOf(e.family, e.form), e.form === 'snub'), l = s.edges.map(([a, b]) => Math.hypot(...s.verts[a].map((x, k) => x - s.verts[b][k])));
      expect([e.en, s.verts.length, s.edges.length, s.faces.length]).toEqual([e.en, V[i], E[i], F[i]]); expect(Math.max(...l) / Math.min(...l)).toBeCloseTo(1, 5);
      for (const f of s.faces) { const a = s.verts[f.idx[0]], n = [0, 0, 0]; f.idx.forEach((q) => s.verts[q].forEach((x, k) => (n[k] += x))); const h = Math.hypot(...n), d = a.reduce((t, x, k) => t + (x * n[k]) / h, 0); for (const v of s.verts) expect(v.reduce((t, x, k) => t + (x * n[k]) / h, 0)).toBeLessThan(d + 1e-6); }
    });
  });
  it('makes the octahedron from the cube by duality', () => { const s = solid('O', [1, 0, 0]), d = dual(s, midradius(s)); expect(d.verts.length).toBe(6); expect(d.edges.length).toBe(12); for (const v of d.verts) expect(Math.hypot(...v)).toBeCloseTo(Math.hypot(...d.verts[0]), 9); });
});
