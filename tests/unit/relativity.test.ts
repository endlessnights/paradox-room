import { describe, expect, it } from 'vitest';
import * as R from '../../src/science/relativity';

describe('special relativity', () => {
  it('gamma', () => { expect(R.gamma(0)).toBe(1); expect(R.gamma(0.6)).toBeCloseTo(1.25, 12); expect(R.gamma(0.8)).toBeCloseTo(5 / 3, 12); });
  it('longitudinal Doppler factor is sqrt((1+b)/(1-b))', () => { expect(R.doppler(1, 0.6)).toBeCloseTo(2, 12); expect(R.doppler(-1, 0.6)).toBeCloseTo(0.5, 12); });
  it('both forms of the Doppler factor agree after aberration', () => { for (const c of [-0.9, -0.2, 0, 0.5, 0.99]) for (const b of [0.1, 0.7, 0.99]) expect(R.dopplerSeen(R.aberrate(c, b), b)).toBeCloseTo(R.doppler(c, b), 9); });
  it('aberration pushes the side view forward: cos = b for a star at 90 degrees', () => { expect(R.aberrate(0, 0.9)).toBeCloseTo(0.9, 12); expect(R.aberrate(1, 0.9)).toBeCloseTo(1, 12); });
  it('a boost keeps the interval', () => { const [x, t] = R.boost(3, 5, 0.7); expect(t * t - x * x).toBeCloseTo(16, 9); });
});
describe('light near a black hole', () => {
  it('critical impact parameter separates capture and escape', () => {
    const b = R.criticalImpact(1); expect(b).toBeCloseTo(2.5980762, 6);
    expect(R.deflection(b * 0.999, 1)).toBe(Infinity); expect(R.deflection(b * 1.001, 1)).toBeLessThan(10);
    for (const [k, fate] of [[0.995, 'fall'], [1.005, 'escape']] as const) { const p = R.photonPath(-400, b * k, 1, 0, 1, 399, { step: 0.02, max: 4000 }); expect(p.fate).toBe(fate); }
  });
  it('weak field: 2 rs / b', () => { expect(R.deflection(1e4, 1, 0.001) * 1e4).toBeCloseTo(2, 2); });
  it('second order: 2 rs/b + 15 pi/16 (rs/b)^2', () => { const b = 60, a = R.deflection(b, 1, 0.0005); expect(a).toBeCloseTo(2 / b + ((15 * Math.PI) / 16) / (b * b), 4); });
  it('sunlight grazing the Sun bends by 1.75 arc seconds', () => { const a = R.deflection(6.957e8 / 2953.25, 1, 0.0005); expect(a * 206265).toBeCloseTo(1.75, 1); });
  it('the drawn path turns by the same angle', () => { const p = R.photonPath(-3000, 4, 1, 0, 1, 2999, { step: 0.01, max: 20000 }); expect(Math.abs(p.turn)).toBeCloseTo(R.deflection(4, 1), 2); });
  it('a ray started sideways at 1.5 rs stays on the circle', () => { const p = R.photonPath(1.5, 0, 0, 1, 1, 50, { step: 0.01, max: 900 }); for (let i = 0; i < 700; i++) expect(Math.hypot(p.pts[2 * i], p.pts[2 * i + 1])).toBeCloseTo(1.5, 1); });
  it('disk shift: face-on gas is only redshifted, approaching gas is brighter', () => { expect(R.diskShift(6, 2, 0)).toBeCloseTo(Math.sqrt(0.5), 9); expect(R.diskShift(8, 2, 8)).toBeGreaterThan(1); });
});
describe('curved space and time', () => {
  it('Flamm surface is continuous at the surface of a star, slope included', () => {
    const rs = 1, S = 2.5, e = 1e-5; expect(R.flamm(S - e, rs, S)).toBeCloseTo(R.flamm(S + e, rs, S), 4);
    const d = (r: number) => (R.flamm(r + e, rs, S) - R.flamm(r - e, rs, S)) / (2 * e); expect(d(S - 3 * e)).toBeCloseTo(d(S + 3 * e), 3); expect(d(S)).toBeCloseTo(Math.sqrt(1 / R.flammSlope(S, rs, S) ** 2 - 1), 3);
  });
  it('geodesics on it keep unit speed', () => { const rs = 1, J = 3, r0 = 12, s: [number, number, number] = [r0, -Math.sqrt(1 - (J * J) / (r0 * r0)), 0]; for (let i = 0; i < 3000; i++) R.flammStep(s, J, rs, 1, 0.01); expect(s[1] ** 2 + (J * J) / s[0] ** 2).toBeCloseTo(1, 4); });
  it('a straight line in rolled-up time is the parabola of a thrown ball when gravity is weak', () => { const g = 1e-3, u = 0.02; for (const t of [1, 5, 20]) expect(R.fallHeight(0, u, g, t)).toBeCloseTo(u * t - (g * t * t) / 2, 3); });
  it('GPS clocks gain about 38 microseconds a day', () => { const q = R.orbitClock(20184e3); expect(q.height).toBeCloseTo(45.7, 0); expect(q.speed).toBeCloseTo(-7.1, 0); expect(q.total).toBeGreaterThan(38); expect(q.total).toBeLessThan(39.2); });
  it('the space station loses time', () => expect(R.orbitClock(420e3).total).toBeLessThan(-20));
});
describe('lens and twins', () => {
  it('ray shooting agrees with the point lens formula', () => { for (const u of [0.6, 1, 1.6]) expect(R.shootGain('point', u, 0, 0.05, 1, 0, 3, 1500)).toBeCloseTo(R.lensGain(u), 1); });
  it('an isothermal halo bends by the same angle everywhere', () => { for (const r of [0.5, 2, 9]) expect(Math.hypot(...R.lensShift('halo', r * 0.6, r * 0.8, 0.7, 0))).toBeCloseTo(0.7, 4); });
  it('lens equation holds for both images', () => { for (const b of [0.1, 0.7, 2]) for (const t of R.lensImages(b, 1.3)) expect(t - (1.3 * 1.3) / t).toBeCloseTo(b, 9); expect(R.lensGain(1)).toBeCloseTo(1.3416, 3); });
  it('instant turns: the traveller ages T / gamma', () => { const q = R.twinTrip(0.8, 4, 0); expect(q.T).toBeCloseTo(10, 3); expect(q.tau).toBeCloseTo(6, 2); });
  it('world line agrees with numerical integration of proper time', () => { const q = R.twinTrip(0.9, 5, 0.6, 20000); let tau = 0, x = 0; for (let i = 1; i < q.pts.length; i++) { const a = q.pts[i - 1], b = q.pts[i], dt = b.t - a.t, v = (a.v + b.v) / 2; tau += dt * Math.sqrt(1 - v * v); x = Math.max(x, b.x); } expect(tau).toBeCloseTo(q.tau, 3); expect(x).toBeCloseTo(5, 3); expect(q.pts[20000].x).toBeCloseTo(0, 6); });
});
