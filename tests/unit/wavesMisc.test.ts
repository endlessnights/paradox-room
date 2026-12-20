import { describe, expect, it } from 'vitest';
import { CRITICAL_GAP, jurin, LIQUIDS, neck, relaxFilm } from '../../src/science/capillary';
import { dopplerRatio, heard, machAngle } from '../../src/science/doppler';
import { meanFlow, tubePressure, tubeResonance } from '../../src/science/rubens';

describe('flame tube', () => {
  const amp = (x: number, f: number) => Math.hypot(...tubePressure(x, f, 2.5));
  it('resonates at n c / 2L with a pressure peak at the piston', () => { const f = tubeResonance(3, 2.5); expect(amp(2.5, f)).toBeGreaterThan(5 * amp(2.5, f * 1.16)); expect(amp(2.5, f)).toBeGreaterThan(8 * amp(2.5 - 2.5 / 6, f)); expect(amp(2.5 - 2.5 / 3, f)).toBeGreaterThan(0.9 * amp(2.5, f)); });
  it('swinging pressure lets less gas out: 1 - a²/16', () => { expect(meanFlow(0)).toBeCloseTo(1, 9); expect(meanFlow(0.4)).toBeCloseTo(1 - 0.01, 3); expect(meanFlow(2)).toBeLessThan(0.8); });
});
describe('Doppler', () => {
  it('ratios and cone', () => { expect(dopplerRatio(0.5, 1)).toBe(2); expect(dopplerRatio(0.5, -1)).toBeCloseTo(2 / 3); expect(dopplerRatio(0, 1, 0.5, 1)).toBe(0.5); expect(machAngle(2)).toBeCloseTo(Math.PI / 6); });
  it('a fast source is heard twice after the cone has passed and not before', () => { const h: number[] = []; for (let i = 0; i <= 400; i++) h.push(i * 0.01, i * 0.01 * 2, 0); expect(heard(h, 401, 4, 7.9, 3, 1).length).toBe(0); expect(heard(h, 401, 4, 4, 1, 1).length).toBe(2); const e = heard(h, 401, 4, 4, 0.01, 1); expect(e[0] * 0.01).toBeCloseTo(0, 1); });
});
describe('capillarity', () => {
  it('Jurin: water climbs 14 mm in a tube of 1 mm radius, mercury sinks', () => { const w = LIQUIDS.water, m = LIQUIDS.mercury; expect(jurin(w.gamma, 0, w.rho, 9.81, 1e-3)).toBeCloseTo(0.01487, 4); expect(jurin(m.gamma, m.theta, m.rho, 9.81, 1e-3)).toBeLessThan(-0.005); });
  it('catenoid neck and the snap', () => { expect(neck(1.3, 1)).toBeGreaterThan(0.55); expect(neck(CRITICAL_GAP + 0.01, 1)).toBe(0); const run = (h: number) => { const r = new Float64Array(41).fill(1), v = new Float64Array(41); let m = 1; for (let i = 0; i < 60000 && m > 0.05; i++) m = relaxFilm(r, v, h, 0.0005, 1, 3); return m; }; expect(run(1.2)).toBeCloseTo(neck(1.2, 1), 2); expect(run(1.4)).toBeLessThan(0.06); });
});
