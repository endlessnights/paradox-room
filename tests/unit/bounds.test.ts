import { describe, expect, it } from 'vitest';
import { HALLS, PLAN, astray } from '../../src/environment/plan';

describe('limits of the museum', () => {
  it('never takes a visitor out of a hall', () => {
    for (const h of HALLS) for (const k of [0.01, 0.5, 0.99]) for (const fly of [true, false]) expect(astray(h.min[0] + k * (h.max[0] - h.min[0]), h.min[1] + k * (h.max[1] - h.min[1]), h.min[2] + k * (h.max[2] - h.min[2]), fly), h.id).toBe(false);
  });
  it('lets a flying visitor look at the building from outside, but not for ever', () => {
    expect(astray(PLAN.halfX + 10, 5, 0, true)).toBe(false); expect(astray(PLAN.halfX + 16, 5, 0, true)).toBe(true); expect(astray(0, 5, -PLAN.halfZ - 16, true)).toBe(true); expect(astray(0, 30, 0, true)).toBe(false); expect(astray(0, 38, 0, true)).toBe(true);
  });
  it('catches a fall and a walk outside the walls', () => {
    expect(astray(0, -2, 0, true)).toBe(false); expect(astray(0, -3.1, 0, true)).toBe(true); expect(astray(0, -3.1, 0, false)).toBe(true); expect(astray(PLAN.halfX + 3, 0, 0, false)).toBe(true); expect(astray(NaN, 0, 0, true)).toBe(true);
  });
});
