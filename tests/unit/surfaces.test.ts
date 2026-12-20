import { describe, expect, it } from 'vitest';
import { boy, clairaut, crossCap, klein4d, kleinBottle, kleinEight, roman, torusCurvature, torusGeodesic, torusSpeed } from '../../src/science/surfaces';

const near = (a: number[], b: number[], d = 6) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], d));
describe('closed surfaces', () => {
  it('glues the Klein bottle with a reflection', () => { for (const v of [0.3, 1.2, 4]) { near(kleinBottle(Math.PI, v), kleinBottle(0, Math.PI - v)); near(kleinEight(2 * Math.PI, v), kleinEight(0, -v)); near(klein4d(2 * Math.PI, v), klein4d(0, -v)); } });
  it('separates the crossing of the bottle in the fourth coordinate', () => {
    let worst = 9; const P: number[][] = []; for (let i = 0; i < 90; i++) for (let j = 0; j < 40; j++) P.push([i, j, ...kleinBottle((i / 90) * Math.PI, (j / 40) * 2 * Math.PI)]);
    for (let a = 0; a < P.length; a += 3) for (let b = a + 1; b < P.length; b += 2) { const du = Math.abs(P[a][0] - P[b][0]); if (du < 18 || du > 72) continue; if (Math.hypot(P[a][2] - P[b][2], P[a][3] - P[b][3], P[a][4] - P[b][4]) < 0.12) worst = Math.min(worst, Math.abs(P[a][5] - P[b][5])); }
    expect(worst).toBeLessThan(9); expect(worst).toBeGreaterThan(0.5);
  });
  it('identifies antipodal points of the projective plane', () => { for (const t of [0.2, 1, 2.5]) near(boy(Math.cos(t), Math.sin(t)), boy(-Math.cos(t), -Math.sin(t))); near(roman(0.6, 0, 0.8), roman(-0.6, 0, -0.8)); near(crossCap(0.6, 0.48, 0.64), crossCap(-0.6, -0.48, -0.64)); });
  it('satisfies Gauss-Bonnet on the torus', () => { let s = 0; const n = 400, R = 1, r = 0.4; for (let i = 0; i < n; i++) { const v = (i / n) * 2 * Math.PI; s += torusCurvature(R, r, v) * r * (R + r * Math.cos(v)); } expect(s / n).toBeCloseTo(0, 10); });
  it('keeps speed and Clairaut constant along torus geodesics', () => { let s = [0, 0.3, 0.5, 1.1]; const a = torusSpeed(s, 1, 0.4), c = clairaut(s, 1, 0.4); for (let i = 0; i < 4000; i++) s = torusGeodesic(s, 1, 0.4, 0.005); expect(torusSpeed(s, 1, 0.4)).toBeCloseTo(a, 6); expect(clairaut(s, 1, 0.4)).toBeCloseTo(c, 6); });
});
