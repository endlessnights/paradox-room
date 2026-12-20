import { describe, expect, it } from 'vitest';
import { countCells, dot4, fold, honeycomb, mul, shift, type Pose } from '../../src/science/coxeter';

const all = [[5, 3, 4], [4, 3, 5], [5, 3, 5], [3, 5, 3], [4, 3, 4], [4, 3, 3], [5, 3, 3], [3, 4, 3]] as const;
describe('regular honeycombs', () => {
  it('finds the curvature of space', () => { expect(all.map(([p, q, r]) => honeycomb(p, q, r).k)).toEqual([-1, -1, -1, -1, 0, 1, 1, 1]); });
  it('mirrors meet at the right angles and at the vertex', () => {
    for (const [p, q, r] of all) { const g = honeycomb(p, q, r), a = (i: number, j: number) => g.n[i][0] * g.n[j][0] + g.n[i][1] * g.n[j][1] + g.n[i][2] * g.n[j][2] + g.k * g.n[i][3] * g.n[j][3]; expect(a(0, 1)).toBeCloseTo(-Math.cos(Math.PI / p)); expect(a(1, 2)).toBeCloseTo(-Math.cos(Math.PI / q)); expect(a(2, 3)).toBeCloseTo(-Math.cos(Math.PI / r)); expect(a(0, 3)).toBeCloseTo(0); expect(a(3, 3)).toBeCloseTo(1); for (const i of [1, 2, 3]) expect(dot4(g.vertex, g.m[i])).toBeCloseTo(0, 8); expect(dot4(g.vertex, g.m[0])).toBeGreaterThan(0); }
  });
  it('known sizes: tesseract, 24-cell, 120-cell and the right-angled dodecahedron', () => {
    expect(honeycomb(4, 3, 3).h).toBeCloseTo(Math.PI / 4); expect(honeycomb(5, 3, 3).h).toBeCloseTo(Math.PI / 10); expect(honeycomb(3, 4, 3).h).toBeCloseTo(Math.PI / 6); expect(honeycomb(5, 3, 4).h).toBeCloseTo(0.8085, 3);
    expect(honeycomb(5, 3, 4).faces).toHaveLength(12); expect(honeycomb(3, 5, 3).faces).toHaveLength(20); expect(countCells(honeycomb(4, 3, 3))).toBe(8); expect(countCells(honeycomb(3, 4, 3))).toBe(24); expect(countCells(honeycomb(5, 3, 3))).toBe(120);
  });
  it('a flight of two inradii ends in the centre of the next cell', () => {
    for (const [p, q, r] of all) { const g = honeycomb(p, q, r); for (const f of g.faces) { const a: Pose = shift(f, 2 * g.h, g.k); fold(a, g); expect(Math.hypot(a[3][0], a[3][1], a[3][2])).toBeLessThan(1e-6); } const b = mul(shift([0, 0, 1], 0.3, g.k), shift([0, 0, 1], -0.3, g.k)); expect(b[3][3]).toBeCloseTo(1); expect(b[2][2]).toBeCloseTo(1); }
  });
});
