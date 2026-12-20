import { describe, expect, it } from 'vitest';
import { census, field, type Maze } from '../../src/science/labyrinth';
describe('triply periodic surfaces', () => {
  const all: Maze[] = ['gyroid', 'primitive', 'diamond'];
  it('has exact gradients', () => { for (const m of all) { const p = [0.3, 1.9, -2.2], g = field(m, p[0], p[1], p[2]); for (let i = 0; i < 3; i++) { const a = [...p], b = [...p]; a[i] += 1e-5; b[i] -= 1e-5; expect((field(m, a[0], a[1], a[2])[0] - field(m, b[0], b[1], b[2])[0]) / 2e-5).toBeCloseTo(g[i + 1], 7); } } });
  it('cuts space into equal halves at level zero', () => { for (const m of all) expect(census(m, 0).share).toBeCloseTo(0.5, 1); expect(census('gyroid', 0.8).share).toBeGreaterThan(0.7); });
  it('has nearly the area of the true minimal surfaces: 3.091, 2.345 and 3.838 per cube', () => { expect(Math.abs(census('gyroid', 0, 60).area - 3.091)).toBeLessThan(0.06); expect(Math.abs(census('primitive', 0, 60).area - 2.345)).toBeLessThan(0.06); expect(Math.abs(census('diamond', 0, 60).area - 3.838)).toBeLessThan(0.08); });
});
