import { describe, expect, it } from 'vitest';
import { naca, rayleigh, regime, reynolds, strouhal, wingOutline } from '../../src/science/flow';

describe('flow numbers', () => {
  it('cylinder regimes and shedding', () => { expect(regime(reynolds(0.1, 0.01, 1e-3))).toBe('creeping'); expect(regime(30)).toBe('twin'); expect(regime(120)).toBe('street'); expect(strouhal(30)).toBe(0); expect(strouhal(150)).toBeCloseTo(0.182, 2); });
  it('NACA 0012 is 12 percent thick near 30 percent of the chord', () => { let m = 0, at = 0; for (let x = 0; x <= 1; x += 0.001) if (naca(x, 0.12) > m) { m = naca(x, 0.12); at = x; } expect(2 * m).toBeCloseTo(0.12, 2); expect(at).toBeCloseTo(0.3, 1); expect(naca(1, 0.12)).toBeCloseTo(0, 3); expect(wingOutline(0.12).length).toBe(48); });
  it('a centimetre of water under one degree is far beyond the onset', () => { expect(rayleigh(9.81, 2.1e-4, 1, 0.01, 1e-6, 1.43e-7)).toBeGreaterThan(10000); });
});
