import { describe, expect, it } from 'vitest';
import { cycleFor, period, regravitate, swing, waveLength } from '../../src/science/pendulumWave';

// the row of the exhibit: 23 pendulums, 24 + n swings in 60 s at small swing, the same Runge-Kutta step
const N = 23, FIRST = 24, CYCLE = 60, H = 1 / 120, len = Array.from({ length: N }, (_, n) => waveLength(n, FIRST, CYCLE)), deg = Math.PI / 180;
const row = (a: number) => { const s = new Float64Array(N * 2); for (let i = 0; i < N; i++) s[i * 2] = a; return s; };
const run = (s: Float64Array, t: number, g = 9.81, b = 0) => { const k = Math.round(t / H), h = t / k; for (let j = 0; j < k; j++) for (let i = 0; i < N; i++) swing(s, i * 2, g / len[i], b, h); };
/** Largest distance of any ball from the common release angle, radians. */
const spread = (s: Float64Array, a: number) => { let m = 0; for (let i = 0; i < N; i++) m = Math.max(m, Math.abs(s[i * 2] - a)); return m; };

describe('pendulum snake: the time of the meeting', () => {
  it('reproduces the independent check: 60.010 s at 3°, 60.332 s at 17°, 61.045 s at 30°', () => {
    expect(cycleFor(FIRST, CYCLE, 3 * deg)).toBeCloseTo(60.010, 3); expect(cycleFor(FIRST, CYCLE, 17 * deg)).toBeCloseTo(60.332, 3); expect(cycleFor(FIRST, CYCLE, 30 * deg)).toBeCloseTo(61.045, 3);
    expect(cycleFor(FIRST, CYCLE, 1e-7)).toBeCloseTo(60, 9);
  });
  it('every pendulum makes its whole number of exact swings in that time: one common factor for all lengths', () => { for (const a of [3, 17, 30].map((d) => d * deg)) { const c = cycleFor(FIRST, CYCLE, a); for (let n = 0; n < N; n++) expect(c / period(len[n], a)).toBeCloseTo(FIRST + n, 9); } });
  for (const d of [3, 17, 30]) it(`the integrated row really meets then at ${d}°, and the old 60 s would miss it`, () => {
    const a = d * deg, c = cycleFor(FIRST, CYCLE, a), s = row(a); run(s, 60); const at60 = spread(s, a); run(s, c - 60); const atC = spread(s, a);
    expect(atC).toBeLessThan(2e-3); if (d >= 17) expect(at60).toBeGreaterThan(10 * atC);
  });
  it('switching the planet keeps the place in the cycle; the cycle scales with √(9.81/g)', () => {
    const a = 17 * deg, c = cycleFor(FIRST, CYCLE, a), s = row(a); run(s, 20); regravitate(s, 9.81, 1.62); run(s, (c - 20) * Math.sqrt(9.81 / 1.62), 1.62); expect(spread(s, a)).toBeLessThan(3e-3);
    const t = row(a); run(t, 20); run(t, (c - 20) * Math.sqrt(9.81 / 1.62), 1.62); expect(spread(t, a)).toBeGreaterThan(0.05); // without the rescale the row falls apart
    expect(cycleFor(FIRST, CYCLE, a, 1.62)).toBeCloseTo(c * Math.sqrt(9.81 / 1.62), 9);
  });
  it('friction or a hand breaks the common rhythm: no meeting at the promised moment', () => {
    const a = 17 * deg, c = cycleFor(FIRST, CYCLE, a), f = row(a); run(f, c, 9.81, 0.02); const ph = Array.from({ length: N }, (_, i) => Math.atan2(-f[i * 2 + 1] / Math.sqrt(9.81 / len[i]), f[i * 2])); expect(Math.max(...ph) - Math.min(...ph)).toBeGreaterThan(0.2);
    const p = row(a); p[10] = 25 * deg; run(p, c); expect(Math.abs(p[10] - a)).toBeGreaterThan(0.05); expect(spread(p, a)).toBeCloseTo(Math.abs(p[10] - a), 12);
  });
});
