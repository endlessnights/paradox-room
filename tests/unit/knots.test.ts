import { describe, expect, it } from 'vitest';
import { curveLength, KNOTS, knotCurve, knotDeterminant, linkingNumber, LINKS, resample, Ropes, sample, type KnotName, type LinkName } from '../../src/science/knots';

const DET: Record<KnotName, number> = { unknot: 1, trefoil: 3, eight: 5, cinque: 5, stevedore: 9, granny: 9, reef: 9, k74: 15, t34: 3 };
const link = (k: LinkName) => { const c = LINKS[k].parts.map((f) => sample(160, f)); return c.flatMap((a, i) => c.slice(i + 1).map((b) => Math.round(linkingNumber(a, b) * 1e6) / 1e6 + 0)); };
describe('knots', () => {
  it('has the right determinant from any direction', () => { for (const k of Object.keys(KNOTS) as KnotName[]) for (const d of [[0.31, 0.22, 0.92], [0.9, 0.2, 0.3], [0.1, 0.8, 0.5]] as [number, number, number][]) expect(knotDeterminant(knotCurve(k, 400), d).det).toBe(DET[k]); });
  it('tells the granny knot from the reef knot by writhe', () => { expect(Math.abs(knotDeterminant(knotCurve('granny', 400)).writhe)).toBe(6); expect(knotDeterminant(knotCurve('reef', 400)).writhe).toBe(0); });
  it('computes linking numbers', () => { expect(link('hopf').map(Math.abs)).toEqual([1]); expect(link('solomon').map(Math.abs)).toEqual([2]); expect(link('borromean').map(Math.abs)).toEqual([0, 0, 0]); expect(link('whitehead').map(Math.abs)).toEqual([0]); expect(link('free').map(Math.abs)).toEqual([0]); });
  it('relaxes a rope without changing the knot or its length', () => { for (const k of ['unknot', 'trefoil', 'eight', 'stevedore'] as KnotName[]) { const c = resample(knotCurve(k, 400), 120), r = new Ropes([c], 0.06, 120), L = curveLength(c); for (let i = 0; i < 600; i++) r.step(1 / 60, { damping: 3, bend: 0.5, repel: 0.02, gravity: 0, iterations: 6 }); expect(knotDeterminant(r.part(0)).det).toBe(DET[k]); expect(curveLength(r.part(0)) / L).toBeCloseTo(1, 1); } });
  it('keeps linked rings together and lets free ones fall', () => {
    const fall = (k: LinkName) => { const r = new Ropes(LINKS[k].parts.map((f) => sample(64, (t) => f(t).map((x) => x * 0.2))), 0.014, 64); let top = 0; for (let i = 0; i < 64; i++) if (r.x[i * 3 + 1] > r.x[top * 3 + 1]) top = i; const p = [...r.x.slice(top * 3, top * 3 + 3)]; for (let i = 0; i < 900; i++) r.step(1 / 120, { damping: 1, bend: 0.8, repel: 0, gravity: 4, iterations: 8, pins: [{ i: top, p }] }); let m = 0; for (let i = 1; i < r.rest.length; i++) { const c = r.part(i); let y = 0; for (let j = 0; j < 64; j++) y += c[j * 3 + 1] / 64; m = Math.min(m, y); } return m; };
    for (const k of ['hopf', 'whitehead', 'solomon'] as LinkName[]) expect(fall(k)).toBeGreaterThan(-1.2); expect(fall('borromean')).toBeGreaterThan(-1.5); expect(fall('free')).toBeLessThan(-4);
  });
});
