import { describe, expect, it } from 'vitest';
import { plateFrequency, plateModes, response } from '../../src/science/plate';

describe('vibrating plates', () => {
  const t = performance.now(), sq = plateModes('square', 48, 60), ms = performance.now() - t, disc = plateModes('disc', 48, 40);
  it('free square plate, nu = 0.3 (Leissa)', () => { [13.468, 19.596, 24.27, 34.801, 34.801, 61.093].forEach((v, i) => expect(Math.abs(sq.lambda[i] / v - 1)).toBeLessThan(0.003)); console.log(`square ${ms.toFixed(0)} ms`, [...sq.lambda.slice(-2)]); });
  it('free round plate, nu = 0.3', () => { const r = [...disc.lambda].map((l) => l / 4); for (const [i, v] of [[0, 5.358], [2, 9.003], [3, 12.439], [5, 20.475]] as const) expect(Math.abs(r[i] / v - 1)).toBeLessThan(0.004); });
  it('modes are orthogonal and normalised', () => { const n = 48, dot = (a: number, b: number) => { let s = 0; for (let i = 0; i < n * n; i++) s += sq.shape[a * n * n + i] * sq.shape[b * n * n + i]; return s / (n * n); }; expect(dot(0, 0)).toBeCloseTo(1, 1); expect(Math.abs(dot(0, 2))).toBeLessThan(0.03); expect(Math.abs(dot(1, 6))).toBeLessThan(0.03); });
  it('triangle has modes too', () => { const m = plateModes('triangle', 32, 20); expect(m.lambda[0]).toBeGreaterThan(5); expect(m.lambda.every((v) => Number.isFinite(v))).toBe(true); });
  it('resonance: a quarter turn behind the force and the largest swing', () => { const r = response(10, [10, 30], [1, 1], 0.02); expect(Math.abs(r.re[0])).toBeLessThan(1e-9); expect(-r.im[0]).toBeCloseTo(50, 6); expect(plateFrequency(13.468, 0.4, 0.002)).toBeGreaterThan(27); });
});
