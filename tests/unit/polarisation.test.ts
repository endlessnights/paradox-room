import { describe, expect, it } from 'vitest';
import { polariser, retarder, squeezedDisc, type Stokes } from '../../src/science/polarisation';

const raw: Stokes = [1, 0, 0, 0], deg = Math.PI / 180;
describe('polarisation', () => {
  it('Malus law', () => { for (const a of [0, 20, 45, 77, 90]) expect(polariser(polariser(raw, 0.3), 0.3 + a * deg)[0]).toBeCloseTo(0.5 * Math.cos(a * deg) ** 2, 12); });
  it('a third polariser between two crossed ones lets light through', () => { const a = polariser(raw, 0); expect(polariser(a, 90 * deg)[0]).toBeCloseTo(0, 12); expect(polariser(polariser(a, 45 * deg), 90 * deg)[0]).toBeCloseTo(1 / 8, 12); });
  it('a half-wave plate mirrors the direction, a quarter-wave plate makes circular light', () => { const a = polariser(raw, 0); expect(polariser(retarder(a, 45 * deg, Math.PI), 90 * deg)[0]).toBeCloseTo(0.5, 12); expect(Math.abs(retarder(a, 45 * deg, Math.PI / 2)[3])).toBeCloseTo(0.5, 12); });
  it('a plate between crossed polarisers passes sin²(2a)·sin²(d/2)', () => { for (const [a, d] of [[0.3, 1.1], [0.7, 4], [1.2, 2.2]]) expect(polariser(retarder(polariser(raw, 0), a, d), Math.PI / 2)[0]).toBeCloseTo(0.5 * Math.sin(2 * a) ** 2 * Math.sin(d / 2) ** 2, 12); });
  it('a retarder keeps the degree of polarisation', () => { const s = retarder(retarder(polariser(raw, 0.2), 0.9, 1.3), 0.1, 2.9); expect(Math.hypot(s[1], s[2], s[3])).toBeCloseTo(s[0], 12); });
  it('squeezed disc: unit stress at the centre, free of shear on the axes, isotropic at the side', () => { expect(squeezedDisc(0, 0)).toEqual([expect.closeTo(1, 8), expect.closeTo(0, 8)]); expect(squeezedDisc(0.5, 0)[1]).toBeCloseTo(0, 9); expect(Math.hypot(...squeezedDisc(1, 0))).toBeCloseTo(0, 6); });
});
