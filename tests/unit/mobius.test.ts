import { describe, expect, it } from 'vitest';
import { angleOf, apply, compose, distance, identity, inverse, mirror, neighbours, segment, translate, triangle, type C } from '../../src/science/mobius';

describe('constant curvature', () => {
  it('translations keep distances on all three surfaces', () => {
    for (const k of [1, 0, -1]) { const p: C = [0.2, -0.1], q: C = [-0.3, 0.25], t = translate([0.31, 0.2], k); expect(distance(apply(t, p), apply(t, q), k)).toBeCloseTo(distance(p, q, k), 10); const u = compose(t, inverse(t)); expect(u.b[0]).toBeCloseTo(0); expect(u.a[0]).toBeCloseTo(1); }
  });
  it('the octant of the sphere has three right angles', () => {
    const r = triangle([0, 0], [1, 0], [0, 1], 1); for (const a of r.angles) expect(a).toBeCloseTo(Math.PI / 2, 8); expect(r.excess).toBeCloseTo(Math.PI / 2, 8);
  });
  it('angles of a plane triangle add to 180, of a hyperbolic one to less', () => {
    expect(triangle([0.1, 0], [0.5, 0.1], [0.2, 0.6], 0).excess).toBeCloseTo(0, 10);
    expect(triangle([0.1, 0], [0.5, 0.1], [0.2, 0.6], -1).excess).toBeLessThan(-0.1);
    expect(triangle([0.9999999, 0], [-0.5, 0.86602535], [-0.5, -0.86602535], -1).excess).toBeCloseTo(-Math.PI, 2); // ideal triangle
  });
  it('walking round a triangle turns the frame by its excess', () => {
    for (const k of [1, 0, -1]) { const P: C[] = [[0, 0], [0.4, 0], [0.1, 0.45]]; let m = identity(k); for (const i of [1, 2, 0]) m = compose(translate(apply(inverse(m), [0, 0]).map((_, j) => apply(m, P[i])[j] * -1) as C, k), m); expect(Math.abs(angleOf(m))).toBeCloseTo(Math.abs(triangle(P[0], P[1], P[2], k).excess), 8); expect(Math.hypot(...m.b)).toBeLessThan(1e-9); }
  });
  it('tiles of {p, q} fit: the angle of the polygon is 360/q', () => {
    for (const [p, q] of [[7, 3], [5, 4], [4, 5], [3, 7], [4, 4], [6, 3], [3, 6], [5, 3], [3, 4], [4, 3]]) { const m = mirror(p, q), v = (i: number): C => [m.corner * Math.cos(((2 * i + 1) * Math.PI) / p), m.corner * Math.sin(((2 * i + 1) * Math.PI) / p)]; expect(triangle(v(1), v(0), v(2), m.k).angles[0]).toBeCloseTo((2 * Math.PI) / q, 6); const c = segment(v(-1), v(0), m.k, 2)[1]; expect(Math.hypot(...c)).toBeCloseTo(m.edge, 8); expect(Math.hypot(...apply(neighbours(p, q)[0], c))).toBeCloseTo(m.edge, 8); }
  });
});
