import { describe, expect, it } from 'vitest';
import { evert, regularity } from '../../src/science/eversion';

describe('sphere eversion', () => {
  it('starts as the unit sphere and ends as the antipodal one', () => {
    for (const u of [0.1, 0.7, 1, 1.6]) for (const v of [0.05, 0.4, 0.8]) { const a = evert(u, v, 0), b = evert(u, v, 5); expect(Math.hypot(...a)).toBeCloseTo(1, 5); for (let i = 0; i < 3; i++) expect(b[i]).toBeCloseTo(-a[i], 5); }
  });
  it('joins the strips without a gap at every stage', () => {
    for (let t = 0; t <= 5; t += 0.35) for (const u of [0.2, 0.9, 1.5]) { const a = evert(u, 0, t), b = evert(u, 1 - 1e-9, t), c = Math.cos((2 * Math.PI) / 8), s = Math.sin((2 * Math.PI) / 8); expect(b[0]).toBeCloseTo(a[0] * c + a[1] * s, 4); expect(b[1]).toBeCloseTo(-a[0] * s + a[1] * c, 4); expect(b[2]).toBeCloseTo(a[2], 4); }
  });
  it('never creases: the normal stays defined everywhere', () => {
    let m = 9; for (let t = 0; t <= 5; t += 0.1) for (let i = 1; i < 40; i++) for (let j = 0; j < 40; j++) m = Math.min(m, regularity(i / 20, j / 40, t)); expect(m).toBeGreaterThan(0.04);
  });
});
