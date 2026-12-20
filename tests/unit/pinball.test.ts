import { describe, expect, it } from 'vitest';
import { STEP, bagatelle, ballEnergy, failTime, stepBall } from '../../src/science/pinball';

const start = [-0.06, 0.4, 0.35, -0.1];
describe('pinball twins', () => {
  it('equal starts stay equal for ever', () => { const T = bagatelle(0.5, 0.9, 0.8), a = Float64Array.from(start), b = Float64Array.from(start); for (let i = 0; i < 40000; i++) { stepBall(T, a); stepBall(T, b); } expect([...a]).toEqual([...b]); });
  it('energy is conserved and the ball stays on the table', () => { const T = bagatelle(0.5, 0.9, 0.8), a = Float64Array.from(start), e = ballEnergy(T, a); let hits = 0; for (let i = 0; i < 60000; i++) { stepBall(T, a, STEP, () => hits++); expect(Math.abs(a[0])).toBeLessThan(0.2401); expect(Math.abs(a[1])).toBeLessThan(0.4401); for (const p of T.pegs) expect(Math.hypot(a[0] - p.x, a[1] - p.y)).toBeGreaterThan(p.r + T.ball - 1e-6); } expect(hits).toBeGreaterThan(60); expect(Math.abs(ballEnergy(T, a) / e - 1)).toBeLessThan(1e-6); });
  it('every extra digit buys about the same short time', () => {
    const T = bagatelle(0.5, 0.9, 0.8), mean = (d: number) => { let s = 0; for (let k = 0; k < 24; k++) s += failTime(T, [start[0] + 0.004 * k, start[1], start[2], start[3]], d); return s / 24; };
    const t3 = mean(3), t7 = mean(7), t11 = mean(11); expect(t7).toBeGreaterThan(t3); expect(t11).toBeLessThan(30); expect((t11 - t7) / (t7 - t3)).toBeGreaterThan(0.6); expect((t11 - t7) / (t7 - t3)).toBeLessThan(1.6); console.log('fail times', t3, t7, t11);
  });
});
