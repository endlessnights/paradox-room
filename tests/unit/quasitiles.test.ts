import { describe, expect, it } from 'vitest';
import { PHI, SPECTRE, applyT, heart, inside, kites, offsets, perp5, rhombs, spectres, type P2 } from '../../src/science/quasitiles';

let s = 3; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const uncovered = (polys: P2[][], c: P2, R: number, n = 1500) => { let bad = 0; for (let i = 0; i < n; i++) { const a = rnd() * 6.2832, r = Math.sqrt(rnd()) * R, x = c[0] + r * Math.cos(a), y = c[1] + r * Math.sin(a); if (polys.filter((p) => inside(p, x, y)).length !== 1) bad++; } return bad; };
describe('aperiodic tilings', () => {
  it('covers the plane once with Penrose rhombs in the golden ratio', () => { const g = offsets([0.31, -0.22]), t = rhombs(g, [40, -17], 22); expect(uncovered(t.map((q) => q.p), [40, -17], 21)).toBe(0); const fat = t.filter((q) => q.fat).length; expect(fat / (t.length - fat)).toBeCloseTo(PHI, 1); for (const q of t) expect(q.k[0] === 1 || q.k[0] === 4).toBe(true); });
  it('keeps the perpendicular shadows inside a bounded window', () => { for (const q of rhombs(offsets([0, 0]), [300, 100], 15)) expect(Math.hypot(...perp5(q.n))).toBeLessThan(2.6); });
  it('covers the plane once with kites and darts, the same ones for every disc', () => {
    const a = kites(0, [6, 3], 9), b = kites(0, [6, 3], 2); expect(uncovered(a.tiles.map((t) => [t.a, t.b, t.c]), [6, 3], 8)).toBe(0); const k = a.tiles.filter((t) => !t.kind).length; expect(k / (a.tiles.length - k)).toBeGreaterThan(1.4); expect(k / (a.tiles.length - k)).toBeLessThan(1.85);
    const far = kites(0, [6, 3], 60).tiles, key = (t: { a: P2; b: P2; c: P2; kind: number }) => { const x = (t.a[0] + t.b[0] + t.c[0]) / 3, y = (t.a[1] + t.b[1] + t.c[1]) / 3; return [t.kind, x, y]; }, all = far.map(key); for (const t of b.tiles) { const [q, x, y] = key(t); expect(all.some((f) => f[0] === q && Math.hypot(f[1] - x, f[2] - y) < 1e-6)).toBe(true); }
  });
  it('repeats itself after four subdivisions', () => { const z = PHI ** 4, a = kites(0, [1.2, 0.5], 1.5).tiles, b = kites(4, [1.2 * z, 0.5 * z], 1.5 * z).tiles; expect(b.length).toBe(a.length); a.forEach((t, i) => expect(Math.hypot(t.a[0] * z - b[i].a[0], t.a[1] * z - b[i].a[1])).toBeLessThan(1e-6)); });
  it('covers the plane once with spectres', () => { const c = heart(3), t = spectres(3, c, 14); expect(uncovered(t.map((q) => SPECTRE.map((p) => applyT(q.t, p))), c, 8)).toBe(0); });
});
