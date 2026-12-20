import { describe, expect, it } from 'vitest';
import { area, lengthFor, volume } from '../../src/science/horn';
describe("Gabriel's horn", () => {
  it('matches numerical integration', () => { let v = 0, a = 0; const L = 20, n = 200000, h = (L - 1) / n; for (let i = 0; i < n; i++) { const x = 1 + (i + 0.5) * h; v += (Math.PI / x / x) * h; a += ((2 * Math.PI) / x) * Math.sqrt(1 + x ** -4) * h; } expect(volume(L)).toBeCloseTo(v, 6); expect(area(L)).toBeCloseTo(a, 6); });
  it('has bounded volume and unbounded area', () => { expect(volume(1e12)).toBeLessThan(Math.PI); expect(area(1e6) - area(1e3)).toBeCloseTo(2 * Math.PI * Math.log(1e3), 5); expect(area(lengthFor(100))).toBeCloseTo(100, 6); });
});
