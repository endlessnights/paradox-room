import { describe, expect, it } from 'vitest';
import { NBody, PLANETS, heliocentric, kepler, orbitXY, periodYears, type Body } from '../../src/science/orbits';

const b = (m: number, x: number, z: number, vx: number, vz: number, r = 1e-4): Body => ({ m, x, y: 0, z, vx, vy: 0, vz, r });
describe('Kepler', () => {
  it('solves the equation', () => { for (const e of [0, 0.2, 0.7, 0.97]) for (const M of [-9, -1, 0.01, 2, 40]) { const E = kepler(M, e); expect(E - e * Math.sin(E)).toBeCloseTo(M, 9); } });
  it('third law: periods of the planets', () => { for (const [id, T] of [['mercury', 0.2408], ['mars', 1.8808], ['jupiter', 11.862], ['saturn', 29.457]] as const) { const p = PLANETS.find((q) => q.id === id)!; expect(36000 / p.rate / T).toBeCloseTo(1, 2); expect(periodYears(p.a) / T).toBeCloseTo(1, 2); } });
  it('second law: equal areas in equal times', () => { const area = (M: number) => { let s = 0; for (let i = 0; i < 400; i++) { const [x, y] = orbitXY(1, 0.6, M + (0.3 * i) / 400), [u, v] = orbitXY(1, 0.6, M + (0.3 * (i + 1)) / 400); s += (x * v - y * u) / 2; } return s; }; expect(area(0)).toBeCloseTo(area(2.5), 6); });
  it('the Earth is closest to the Sun at the beginning of January', () => { const e = PLANETS[2]; expect(heliocentric(e, 0.008).r).toBeCloseTo(0.9833, 3); expect(heliocentric(e, 0.508).r).toBeCloseTo(1.0167, 3); });
});
describe('N-body', () => {
  it('circular orbit returns after 2 pi', () => { const s = new NBody(); s.bodies = [b(1, 0, 0, 0, 0), b(1e-9, 1, 0, 0, 1)]; s.advance(2 * Math.PI, false, 4000); expect(s.bodies[1].x).toBeCloseTo(1, 4); expect(s.bodies[1].z).toBeCloseTo(0, 3); });
  it('keeps energy and momentum over a hundred orbits of an eccentric binary', () => { const s = new NBody(); s.bodies = [b(1, 0, 0, 0, 0), b(0.5, 1, 0, 0, 0.7), b(1e-3, 5, 0, 0, 0.5)]; s.centre(); const e = s.energy().total; for (let i = 0; i < 4000; i++) s.advance(0.1, false); expect(Math.abs(s.energy().total / e - 1)).toBeLessThan(1e-3); for (const p of s.momentum()) expect(Math.abs(p)).toBeLessThan(1e-10); });
  it('merging keeps mass and momentum', () => { const s = new NBody(); s.bodies = [b(2, 0, 0, 0, 0, 0.1), b(1, 0.5, 0, -1, 0.2, 0.1)]; const p = s.momentum(); s.advance(2); expect(s.bodies.length).toBe(1); expect(s.bodies[0].m).toBe(3); s.momentum().forEach((v, i) => expect(v).toBeCloseTo(p[i], 9)); });
});
