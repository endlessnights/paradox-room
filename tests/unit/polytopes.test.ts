import { describe, expect, it } from 'vitest';
import { cellEdges, cliffordFigure, hopfFigure, klein4, kleinFigure, matchEdges, polytope, polytopeFigure, slice, type PolytopeName } from '@/science/polytopes';
import { PLANES, apply4, det4, dist4, dot4, identity4, len4, mul4, orthonormalize4, project4, rotatePlane, type V4 } from '@/science/math4';

const COUNTS: Record<PolytopeName, [number, number, number, number]> = { '5': [5, 10, 10, 5], '8': [16, 32, 24, 8], '16': [8, 24, 32, 16], '24': [24, 96, 96, 24], '120': [600, 1200, 720, 120], '600': [120, 720, 1200, 600] };

describe('regular 4-polytopes', () => {
  for (const [name, c] of Object.entries(COUNTS) as [PolytopeName, number[]][]) it(`${name}-cell has the right element counts`, () => {
    const p = polytope(name);
    expect([p.vertices.length, p.edges.length, p.faces.length, p.cells.length]).toEqual(c);
    expect(c[0] - c[1] + c[2] - c[3]).toBe(0); // Euler characteristic of the 3-sphere
    for (const v of p.vertices) expect(len4(v)).toBeCloseTo(1, 9);
    const L = p.edges.map(([a, b]) => dist4(p.vertices[a], p.vertices[b])); expect(Math.max(...L) - Math.min(...L)).toBeLessThan(1e-9);
    const E = new Set(p.edges.map(([a, b]) => `${a},${b}`)); // every face is a closed polygon of edges
    for (const f of p.faces) f.forEach((v, i) => { const w = f[(i + 1) % f.length]; expect(E.has(`${Math.min(v, w)},${Math.max(v, w)}`)).toBe(true); });
  });
});
describe('4D rotations', () => {
  it('preserve lengths and orientation in all six planes', () => {
    let m = identity4(); PLANES.forEach(([i, j], k) => rotatePlane(m, i, j, 0.3 + k * 0.7));
    expect(det4(m)).toBeCloseTo(1, 10); const p: V4 = [0.1, -0.7, 0.3, 0.5]; expect(len4(apply4(m, p))).toBeCloseTo(len4(p), 12);
    for (let i = 0; i < 20000; i++) rotatePlane(m, 0, 3, 0.01); m = orthonormalize4(m); expect(det4(m)).toBeCloseTo(1, 12);
  });
  it('move only the two axes of the plane', () => { const m = rotatePlane(identity4(), 0, 3, Math.PI / 2), q = apply4(m, [1, 2, 3, 0]); expect(q[3]).toBeCloseTo(1); expect(q[0]).toBeCloseTo(0); expect(q[1]).toBe(2); expect(q[2]).toBe(3); });
  it('compose as matrices', () => { const a = rotatePlane(identity4(), 0, 1, 0.4), b = rotatePlane(identity4(), 2, 3, 1.1), p: V4 = [1, 2, 3, 4], x = apply4(mul4(a, b), p), y = apply4(a, apply4(b, p)); x.forEach((v, i) => expect(v).toBeCloseTo(y[i], 12)); });
  it('projection keeps the 3-sphere inside the unit ball and becomes orthographic far away', () => {
    for (const v of polytope('120').vertices) expect(Math.hypot(...project4(v, 1.7))).toBeLessThanOrEqual(1 + 1e-9);
    const p = project4([0.3, 0.2, 0.1, 0.9], 1e7); expect(p[0]).toBeCloseTo(0.3, 5);
  });
});
describe('sections', () => {
  it('tesseract: cube, then the cell-first and vertex-first octahedron', () => {
    const p = polytope('8'), ce = cellEdges(p); expect(ce.every((c) => c.length === 12)).toBe(true);
    const cube = slice(p.vertices, ce, 0.1); expect(cube.length).toBe(6); expect(cube.every((f) => f.points.length === 4)).toBe(true);
    // rotate a vertex onto the w axis
    let best = identity4(); const m = identity4(); rotatePlane(m, 0, 1, Math.PI / 4); rotatePlane(m, 2, 3, Math.PI / 4); rotatePlane(m, 1, 3, Math.PI / 4); best = m;
    const r = p.vertices.map((v) => apply4(best, v)); expect(Math.max(...r.map((v) => v[3]))).toBeCloseTo(1, 9);
    const oct = slice(r, ce, 0); expect(oct.length).toBe(8); expect(oct.every((f) => f.points.length === 3)).toBe(true);
    expect(slice(r, ce, 1.2).length).toBe(0);
  });
  it('faces of a section are planar and wound outwards', () => {
    const p = polytope('120'), s = slice(p.vertices, cellEdges(p), 0.123); expect(s.length).toBeGreaterThan(30);
    for (const f of s) { const [a, b, c] = f.points, n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])]; expect(n[0] * a[0] + n[1] * a[1] + n[2] * a[2]).toBeGreaterThan(-1e-9); }
  });
});
describe('figures and morphs', () => {
  it('Hopf fibres are great circles', () => { const f = hopfFigure(); for (const [a, b] of f.edges) { expect(len4(f.points[a])).toBeCloseTo(1, 12); expect(dot4(f.points[a], f.points[b])).toBeCloseTo(Math.cos((2 * Math.PI) / 10), 9); } });
  it('the Klein bottle closes with a flip and never meets itself', () => {
    const a = klein4(2 * Math.PI, 0.7), b = klein4(0, -0.7); a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 12));
    const f = kleinFigure(); let min = Infinity; for (let i = 0; i < f.points.length; i++) for (let j = 0; j < i; j++) min = Math.min(min, dist4(f.points[i], f.points[j])); expect(min).toBeGreaterThan(0.02);
    const L = f.edges.map(([i, j]) => dist4(f.points[i], f.points[j])); expect(Math.max(...L)).toBeLessThan(0.25);
  });
  it('matching covers every edge of both figures', () => {
    for (const [A, B] of [[polytopeFigure('8'), polytopeFigure('600')], [cliffordFigure(), polytopeFigure('5')]] as const) {
      const m = matchEdges(A, B), key = (v: V4) => v.map((x) => x.toFixed(6)).join(); expect(m.length).toBe(Math.max(A.edges.length, B.edges.length));
      const un = (f: typeof A, s: Set<string>) => f.edges.every(([i, j]) => s.has(key(f.points[i]) + key(f.points[j])) || s.has(key(f.points[j]) + key(f.points[i])));
      expect(un(A, new Set(m.map((e) => key(e.a0) + key(e.a1))))).toBe(true); expect(un(B, new Set(m.map((e) => key(e.b0) + key(e.b1))))).toBe(true);
    }
  });
});
