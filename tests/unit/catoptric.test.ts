import { describe, expect, it } from 'vitest';
import { bounce, seenIn, voronoi } from '../../src/science/catoptric';
import type { P2, P3 } from '../../src/science/perspective';

describe('cylindrical mirror', () => {
  const eye: P3 = [0, 0.9, 1.6], r = 0.13;
  it('can be walked backwards', () => {
    for (const x of [-0.1, -0.03, 0.001, 0.06, 0.1]) for (const y of [0.02, 0.1, 0.2]) {
      const b = bounce(eye, [x, y, 0], r)!;
      expect(Math.hypot(b.mirror[0], b.mirror[2])).toBeCloseTo(r, 9);
      const back = seenIn(eye, b.table, r);
      for (let i = 0; i < 3; i++) expect(back[i]).toBeCloseTo(b.mirror[i], 6);
    }
  });
  it('looks wrong from another place', () => {
    const b = bounce(eye, [0.06, 0.1, 0], r)!, m = seenIn([0.7, 0.9, 1.3], b.table, r);
    expect(Math.hypot(m[0] - b.mirror[0], m[1] - b.mirror[1], m[2] - b.mirror[2])).toBeGreaterThan(0.02);
  });
});
describe('voronoi', () => {
  it('tiles the outline', () => {
    const sq: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]], area = (p: P2[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2);
    const c = voronoi([[0.2, 0.3], [0.7, 0.6], [0.5, 0.1], [0.1, 0.9]], sq);
    expect(c.reduce((s, p) => s + area(p), 0)).toBeCloseTo(1, 9);
  });
});
