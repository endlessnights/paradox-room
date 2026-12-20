import { describe, expect, it } from 'vitest';
import { beatDistance, gasPath, intensity, lineIntensity, pathDifference, SODIUM, tiltPath } from '../../src/science/interference';

describe('two-beam interference', () => {
  it('bright at whole waves, dark at half waves', () => { expect(lineIntensity(1.2656, 0.6328)).toBeCloseTo(1, 9); expect(lineIntensity(0.3164, 0.6328)).toBeCloseTo(0, 9); });
  it('half a wavelength of mirror travel is one fringe', () => { expect(pathDifference(0.3164, 0)).toBeCloseTo(0.6328, 9); });
  it('sodium fringes wash out every 0.29 mm', () => {
    expect(beatDistance(SODIUM[0][0], SODIUM[1][0])).toBeCloseTo(291, 0);
    const contrast = (d: number) => { let a = 1, b = 0; for (let x = 0; x < 0.6; x += 0.01) { const i = intensity('sodium', 2 * d + x); a = Math.min(a, i); b = Math.max(b, i); } return b - a; }; expect(contrast(0)).toBeGreaterThan(0.95); expect(contrast(145.4)).toBeLessThan(0.4); expect(contrast(291)).toBeGreaterThan(0.95);
  });
  it('white light interferes only within a few wavelengths', () => { const span = (c: number) => { let a = 1, b = 0; for (let x = -0.4; x < 0.4; x += 0.02) { const i = intensity('white', c + x); a = Math.min(a, i); b = Math.max(b, i); } return b - a; }; expect(span(0)).toBeGreaterThan(0.9); expect(span(8)).toBeLessThan(0.05); });
  it('air in a 10 cm cell shifts about 88 red fringes', () => { expect(gasPath(10, 1) / 0.6328).toBeCloseTo(87.5, 0); });
  it('ten arc seconds over 10 mm is about one and a half waves', () => { expect(tiltPath(10, 10) / 0.6328).toBeCloseTo(1.53, 1); });
});
