import { describe, expect, it } from 'vitest';
import { criticalLength, criticalMagnetisation, drive, foldPoint, hexAmplitude, hexRate, step } from '../../src/science/ferro';

describe('ferrofluid', () => {
  it('real spikes stand about a centimetre apart', () => { expect(criticalLength(0.025, 1200)).toBeCloseTo(0.0092, 3); });
  it('critical magnetisation of a typical liquid is 5 to 10 kA/m', () => { const m = criticalMagnetisation(0.025, 1200, 2); expect(m).toBeGreaterThan(5000); expect(m).toBeLessThan(10000); });
  it('steady hexagons really are steady, and need a smaller field to live than to appear', () => { for (const e of [-0.1, 0, 0.2, 0.42]) expect(hexRate(hexAmplitude(e)!, e)).toBeCloseTo(0, 12); expect(foldPoint()).toBeLessThan(-0.12); expect(hexAmplitude(foldPoint() - 0.01)).toBeNull(); });
  it('slow up and down sweep gives a loop', () => {
    let A = 1e-3, up = 0, down = 0; const run = (b: number) => { for (let i = 0; i < 4000; i++) A = Math.max(1e-3, A + 0.02 * hexRate(A, b * b - 1)); };
    for (let b = 0.8; b < 1.2; b += 0.01) { run(b); if (A > 0.1) { up = b; break; } } for (let b = up; b > 0.7; b -= 0.01) { run(b); if (A < 0.05) { down = b; break; } } expect(up).toBeGreaterThan(0.99); expect(down).toBeLessThan(0.95); });
  it('noise on a grid grows into a pattern of the predicted height', () => {
    const n = 48, u = Float64Array.from({ length: n * n }, (_, i) => 0.05 * Math.sin(i * 12.9898) * Math.cos(i * 4.1)); for (let i = 0; i < 9000; i++) step(u, n, 0.3, (2 * Math.PI) / 7, 0.02); let top = -9; for (const v of u) top = Math.max(top, v); expect(top / (6 * hexAmplitude(0.3)!)).toBeGreaterThan(0.8); expect(top / (6 * hexAmplitude(0.3)!)).toBeLessThan(1.3); });
  it('the drive saturates', () => { expect(drive(1)).toBe(0); expect(drive(9)).toBeLessThan(0.2201); expect(drive(0)).toBe(-1); });
});
