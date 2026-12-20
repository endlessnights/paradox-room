import { describe, expect, it } from 'vitest';
import { comb, crowns, hairField, icoSphere, relax, torusMesh } from '../../src/science/hair';
import { rng } from '../../src/science/math4';

const sum = (c: { index: number }[]) => c.reduce((s, x) => s + x.index, 0);
describe('hairy ball', () => {
  it('always has crowns that add up to 2 on a sphere', () => { const g = icoSphere(16), r = rng(5), f = hairField(g.p, g.p, g.tri, () => [1, 0.2, 0.1]); expect(sum(crowns(f))).toBe(2); for (let i = 0; i < 40; i++) { comb(f, g.p[Math.floor(r() * g.p.length)], [r() - 0.5, r() - 0.5, r() - 0.5].map((x) => x * 2), 0.5, 0.9); expect(sum(crowns(f))).toBe(2); } for (let i = 0; i < 300; i++) relax(f, 0.5); const c = crowns(f); expect(sum(c)).toBe(2); expect(c.length).toBeLessThan(6); });
  it('can comb a torus without any crown', () => { const g = torusMesh(48, 24, 1, 0.4), r = rng(7), f = hairField(g.p, g.n, g.tri, (p) => [-p[2], 0, p[0]]); expect(crowns(f).length).toBe(0); for (let i = 0; i < 25; i++) { comb(f, g.p[Math.floor(r() * g.p.length)], [r() - 0.5, r() - 0.5, r() - 0.5].map((x) => x * 2), 0.4, 0.9); expect(sum(crowns(f))).toBe(0); } });
});
