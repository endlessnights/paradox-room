import { describe, expect, it } from 'vitest';
import { hull, pictures, SETS, surfaceNets } from '../../src/science/visualHull';

describe('visual hull', () => {
  for (const key of Object.keys(SETS)) it(`${key}: one solid piece that casts all three shadows`, () => {
    const h = hull(SETS[key], 56), m = surfaceNets(h.field, h.n), [F, S, T] = pictures(SETS[key]); expect(Math.min(...h.cover)).toBeGreaterThan(0.93); expect(m.idx.length).toBeGreaterThan(3000);
    for (let i = 0; i < m.pos.length; i += 3) { const [x, y, z] = [m.pos[i], m.pos[i + 1], m.pos[i + 2]]; expect(Math.max(F(x, y), S(-z, y), T(x, -z))).toBeLessThan(0.045); }
    // outward winding: the signed volume is positive
    let v = 0; for (let i = 0; i < m.idx.length; i += 3) { const p = [0, 1, 2].map((k) => Array.from(m.pos.slice(m.idx[i + k] * 3, m.idx[i + k] * 3 + 3))); v += p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0]); } expect(v).toBeGreaterThan(0);
  });
});
