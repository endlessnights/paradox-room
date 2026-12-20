import { describe, expect, it } from 'vitest';
import { maxima, refractAngle, shallowSpeed, step1d, waveSpeed } from '../../src/science/ripples';

describe('ripples', () => {
  it('long waves run at the square root of g h', () => { expect(shallowSpeed(0.01)).toBeCloseTo(0.313, 3); expect(waveSpeed(5, 0.01)).toBeCloseTo(shallowSpeed(0.01), 3); });
  it('slowest deep water ripple: 23 cm/s at 1.7 cm', () => { let best = 9, at = 0; for (let l = 0.003; l < 0.1; l += 0.0001) { const c = waveSpeed(l, 1); if (c < best) { best = c; at = l; } } expect(best).toBeCloseTo(0.231, 2); expect(at).toBeCloseTo(0.0171, 3); });
  it('two sources three wavelengths apart have seven maxima', () => { expect(maxima(0.3, 0.1).length).toBe(7); expect(maxima(0.3, 0.1, Math.PI).length).toBe(6); expect(maxima(0.3, 0.1)[4]).toBeCloseTo(Math.asin(1 / 3), 6); });
  it('refraction and total reflection', () => { expect(refractAngle(0.5, 1, 0.5)).toBeCloseTo(Math.asin(Math.sin(0.5) / 2), 9); expect(refractAngle(1.2, 0.5, 1)).toBeNull(); });
  it('the grid scheme carries a pulse at the right speed', () => { const n = 600, c = 0.5, f = (x: number) => Math.exp(-(((x - 150) / 12) ** 2)), now = Float64Array.from({ length: n }, (_, i) => f(i)), was = Float64Array.from({ length: n }, (_, i) => f(i + c)); for (let i = 0; i < 400; i++) step1d(now, was, c); let m = 0; now.forEach((v, i) => { if (v > now[m]) m = i; }); expect(m).toBeGreaterThan(347); expect(m).toBeLessThan(352); });
});
