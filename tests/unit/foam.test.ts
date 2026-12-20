import { describe, expect, it } from 'vitest';
import { delaunay, measure, paint, voronoi3, type P2, type P3 } from '../../src/science/foam';

let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
describe('Voronoi cells', () => {
  it('fills a box without gaps', () => { const p: P3[] = Array.from({ length: 40 }, () => [rnd() - 0.5, rnd() - 0.5, rnd() * 1.4 - 0.7] as P3), c = voronoi3(p, [0.5, 0.5, 0.7]); expect(c.reduce((a, q, i) => a + measure(q, p[i]).volume, 0)).toBeCloseTo(1.4, 8); c.forEach((q, i) => q.forEach((f) => { if (f.id >= 0) expect(c[f.id].some((g) => g.id === i)).toBe(true); })); });
  it('gives truncated octahedra on the body-centred lattice', () => {
    const p: P3[] = []; for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) { p.push([x, y, z]); p.push([x + 0.5, y + 0.5, z + 0.5]); }
    const i = p.findIndex((q) => q.every((x) => x === 0)), c = voronoi3(p, [3, 3, 3])[i].filter((f) => measure([f], [0, 0, 0]).area > 1e-6), m = measure(c, p[i]); expect(c.length).toBe(14); expect(m.volume).toBeCloseTo(0.5, 9);
  });
  it('triangulates with empty circles and the right Euler number', () => {
    const p: P2[] = Array.from({ length: 30 }, () => [rnd() * 1.6 - 0.8, rnd() * 1.6 - 0.8] as P2), t = delaunay(p), q = (v: P2) => v[0] ** 2 + v[1] ** 2;
    for (const [a, b, c] of t) { const [A, B, C] = [p[a], p[b], p[c]], d = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1])), x = (q(A) * (B[1] - C[1]) + q(B) * (C[1] - A[1]) + q(C) * (A[1] - B[1])) / d, y = (q(A) * (C[0] - B[0]) + q(B) * (A[0] - C[0]) + q(C) * (B[0] - A[0])) / d, r = Math.hypot(A[0] - x, A[1] - y); for (const v of p) expect(Math.hypot(v[0] - x, v[1] - y)).toBeGreaterThan(r - 1e-9); }
    const e = new Set(t.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]].map(([i, j]) => Math.min(i, j) * 100 + Math.max(i, j)))); expect(p.length - e.size + t.length + 1).toBe(2);
  });
  it('paints equal halves for two points in every metric', () => { for (const m of ['euclid', 'taxi', 'chess', 'weight'] as const) { const r = paint([[-0.4, 0], [0.4, 0]], m, [0, 0], 100); expect(r.share[0]).toBeCloseTo(0.5, 2); expect(r.pairs).toEqual([[0, 1]]); } });
});
