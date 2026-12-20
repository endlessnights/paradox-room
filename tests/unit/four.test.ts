import { describe, expect, it } from 'vitest';
import { alignW, CUBE_EDGES, CUBE_FACES, hopfFibre, hopfMap, knotCurve, slice3, solid, SOLIDS, tesseractNet, Thread4 } from '../../src/science/four';
import { knotDeterminant } from '../../src/science/knots';
import { apply4, det4, dist4, dot4, type V4 } from '../../src/science/math4';

describe('tesseract net', () => {
  it('closes into the 16 corners of a tesseract', () => { const s = new Set(tesseractNet(0).flat().map((v) => v.map((x) => Math.round(x * 1e6) + 0).join())); expect(s.size).toBe(16); });
  it('lies flat when open and keeps every cube rigid on the way', () => { for (const v of tesseractNet(1).flat()) expect(v[3]).toBeCloseTo(-1, 9); for (const a of [0, 0.2, 0.5, 0.9, 1]) for (const c of tesseractNet(a)) for (const [i, j] of CUBE_EDGES) expect(dist4(c[i], c[j])).toBeCloseTo(2, 9); });
  it('has 12 edges and 6 faces per cube', () => { expect(CUBE_EDGES.length).toBe(12); expect(CUBE_FACES.length).toBe(6); });
});
describe('Hopf map', () => {
  it('sends a whole fibre to its base point', () => { for (const b of [[0.6, 0, 0.8], [0, -0.6, -0.8], [0.48, 0.64, 0.6]]) for (const t of [0, 1, 2.5, 5]) { const v = hopfFibre(b, t), h = hopfMap(v); expect(dot4(v, v)).toBeCloseTo(1, 9); for (let i = 0; i < 3; i++) expect(h[i]).toBeCloseTo(b[i], 9); } });
});
describe('helpers', () => {
  it('turns any direction to w by a rotation', () => { for (const d of [[1, 2, 3, 4], [1, 0, 0, 0], [0, 0, 0, -1], [1, 1, 1, 1]] as V4[]) { const m = alignW(d), l = Math.hypot(...d), v = apply4(m, d); expect(v[3]).toBeCloseTo(l, 9); expect(Math.abs(det4(m))).toBeCloseTo(1, 9); } });
  it('knows the edges of the solids and their middle sections', () => { const E = { tetra: 6, cube: 12, octa: 12, rhombic: 24, dodeca: 30, icosa: 30 }; for (const k of Object.keys(SOLIDS) as (keyof typeof SOLIDS)[]) expect(solid(k).e.length, k).toBe(E[k]); const c = solid('cube'); expect(slice3(c.v, c.e, 0.1).length).toBe(4); const o = solid('icosa'); expect(slice3(o.v, o.e, 0.01).length).toBeGreaterThan(5); });
});
describe('a thread in 4D', () => {
  for (const key of ['trefoil', 'eight', 'cinque', 'stevedore', 'k74', 't34'] as const) it(`${key} stays knotted in 3D and opens in 4D`, () => {
    const T = new Thread4(120, 3.6); T.load(knotCurve(key, 600)); for (let i = 0; i < 900; i++) T.step(1 / 60); T.measure(); const r3 = T.roundness(), d3 = T.minShadow; let det = 0; { const c = new Float64Array(360); for (let i = 0; i < 120; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = T.p[i * 4 + k]; det = knotDeterminant(c).det; }
    expect(det).toBe(knotDeterminant(knotCurve(key, 400)).det); expect(r3).toBeLessThan(0.75); expect(d3).toBeGreaterThan(0.05); expect(T.range()).toBeLessThan(0.02);
    T.free = 1; let min = Infinity, cross = Infinity; const t0 = T.time; for (let i = 0; i < 6000 && T.roundness() < 0.985; i++) { T.step(1 / 60); if (i % 3 === 0) { T.measure(); min = Math.min(min, T.minD); cross = Math.min(cross, T.minShadow); } }
    if (process.env.TALK) console.log(key, 'det', det, 'round 3D', r3.toFixed(3), 'after', (T.time - t0).toFixed(1), 's', T.roundness().toFixed(3), 'min 4D', min.toFixed(3), 'min shadow', cross.toFixed(4)); expect(T.roundness()).toBeGreaterThan(0.97); expect(min).toBeGreaterThan(0.04); expect(cross).toBeLessThan(min * 0.6);
  }, 60000);
});
