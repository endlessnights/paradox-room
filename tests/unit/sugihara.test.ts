import { describe, expect, it } from 'vitest';
import { OUTLINES, onPlane, rim } from '../../src/science/sugihara';
import type { P3 } from '../../src/science/perspective';

describe('ambiguous cylinders', () => {
  const e1: P3 = [0, 1.66, 1.25], e2: P3 = [0, 1.66, -2.35], h = 0.98, gap = (p: P3, q: P3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  for (const [a, b] of [['circle', 'diamond'], ['right', 'left'], ['heart', 'heart'], ['star', 'hexagon']]) it(`${a} and ${b} from the two eyes, neither from elsewhere`, () => {
    const c = rim(e1, e2, h, OUTLINES[a], OUTLINES[b], 0.17, 80); let off = 0;
    c.p.forEach((p, i) => { expect(gap(onPlane(e1, p, h), c.a[i])).toBeLessThan(1e-9); expect(gap(onPlane(e2, p, h), c.b[i])).toBeLessThan(1e-9); off = Math.max(off, gap(onPlane([1.2, 1.66, 0.4], p, h), c.a[i])); });
    expect(off).toBeGreaterThan(0.01);
  });
});
