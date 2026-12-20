import { describe, expect, it } from 'vitest';
import { basin, magnetEnergy, magnetStep, nearest, ring, type MagnetSystem } from '../../src/science/magnetPendulum';

const S = (o: Partial<MagnetSystem> = {}): MagnetSystem => ({ k: 0.5, c: 0.2, q: 1, h: 0.25, magnets: ring(3, 1), ...o });
describe('magnetic pendulum', () => {
  it('conserves energy without friction', () => { const q = S({ c: 0 }), s = [1.7, 0.4, 0, 0], e = magnetEnergy(q, s); for (let i = 0; i < 2000; i++) magnetStep(q, s, 0.005); expect(magnetEnergy(q, s)).toBeCloseTo(e, 4); });
  it('without magnets it is an ordinary oscillator', () => { const q = S({ c: 0, magnets: [] }), s = [1, 0, 0, 0], T = (2 * Math.PI) / Math.sqrt(0.5), n = 1000; for (let i = 0; i < n; i++) magnetStep(q, s, T / n); expect(s[0]).toBeCloseTo(1, 8); expect(s[2]).toBeCloseTo(0, 8); });
  it('a bob next to a magnet stays there', () => { const q = S(); q.magnets.forEach(([x, y], i) => expect(basin(q, x * 1.02, y * 1.02).magnet).toBe(i)); });
  it('the map has the threefold symmetry of the magnets', () => { const q = S(), c = Math.cos((2 * Math.PI) / 3), s = Math.sin((2 * Math.PI) / 3); let same = 0; for (let i = 0; i < 40; i++) { const x = 0.35 + 0.02 * i, y = 0.9 - 0.03 * i, a = basin(q, x, y).magnet, b = basin(q, c * x - s * y, s * x + c * y).magnet; if (b === (a + 1) % 3) same++; } expect(same).toBeGreaterThan(36); });
  it('neighbouring starts far away end at different magnets', () => { const q = S({ c: 0.12 }), seen = new Set<number>(); for (let i = 0; i < 60; i++) seen.add(basin(q, 1.6 + i * 1e-3, 1.1, 80).magnet); expect(seen.size).toBe(3); expect(nearest(q, 0, 2)).toBe(0); });
});
