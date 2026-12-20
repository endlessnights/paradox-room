import { describe, expect, it } from 'vitest';
import { ballCapacity, ballLimit, fieldLine, gapVoltage, poleField, polePotential } from '../../src/science/poles';

describe('poles and charges', () => {
  const dip = [-0.5, 0, 0, -1, 0.5, 0, 0, 1];
  it('dipole falls with the cube of the distance', () => { const a = poleField(dip, 2, 10, 0, 0, new Float64Array(3))[0], b = poleField(dip, 2, 20, 0, 0, new Float64Array(3))[0]; expect(a / b).toBeCloseTo(8, 0); expect(a).toBeCloseTo(2 / 1000, 4); });
  it('field is minus the slope of the potential', () => { const e = 1e-5, f = poleField(dip, 2, 0.3, 0.4, 0.2, new Float64Array(3)); expect(f[1]).toBeCloseTo(-(polePotential(dip, 2, 0.3, 0.4 + e, 0.2) - polePotential(dip, 2, 0.3, 0.4 - e, 0.2)) / (2 * e), 5); });
  it('a line runs from plus to minus and stays in its plane', () => { const o = new Float32Array(3000), n = fieldLine(dip, 2, 0.5, 0.06, 0, 1, 0.02, 1000, 0.05, () => true, o); expect(o[(n - 1) * 3]).toBeLessThan(-0.4); expect(Math.abs(o[(n - 1) * 3 + 2])).toBeLessThan(1e-6); });
  it('a ball of 17 cm holds about half a million volts', () => { expect(ballLimit(0.17)).toBeCloseTo(510000, 3); expect(ballCapacity(0.17) * 1e12).toBeCloseTo(18.9, 0); expect(gapVoltage(0.02, 0.17)).toBeLessThan(gapVoltage(0.1, 0.17)); });
});
