import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { beat, dipole, radial, sameState, SHOWN_BEAT, slowdown, superposition, type State } from '../../src/science/hydrogen';

const integrate = (f: (x: number) => number, a: number, b: number, n = 6000) => { let s = 0; for (let i = 0; i < n; i++) s += f(a + ((b - a) * (i + 0.5)) / n); return (s * (b - a)) / n; };
/** States offered as the second one on the dome. */
const SECOND: State[] = [[1, 0, 0], [2, 0, 0], [2, 1, 0], [2, 1, 1], [3, 2, 0], [3, 2, 2], [4, 3, 0]];

describe('hydrogen under glass', () => {
  it('the same state chosen twice is that state, normalised', () => {
    for (const a of SECOND) { expect(sameState(a, a)).toBe(true); expect(superposition(a, a, 0.5)).toEqual([1, 0]); }
    // 2s + 2s: the cloud keeps the norm of a single state instead of doubling it
    const [c1, c2] = superposition([2, 0, 0], [2, 0, 0], 0.5); expect(integrate((r) => (c1 * radial(2, 0, r) + c2 * radial(2, 0, r)) ** 2 * r * r, 0, 120)).toBeCloseTo(1, 4);
  });
  it('different states: amplitudes are normalised and the radial overlap vanishes', () => {
    for (const w of [0, 0.3, 0.5, 1]) { const [a, b] = superposition([3, 0, 0], [1, 0, 0], w); expect(a * a + b * b).toBeCloseTo(1, 12); expect(integrate((r) => (a * radial(3, 0, r) + b * radial(1, 0, r)) ** 2 * r * r, 0, 160)).toBeCloseTo(1, 4); }
    expect(superposition([3, 2, 1], null, 0.7)).toEqual([1, 0]); expect(sameState([2, 1, 1], [2, 1, -1])).toBe(false);
  });
  it('the tempo of the beat is a convention: the slow-down depends on the pair and stays within what the card says', () => {
    let lo = Infinity, hi = 0; for (let n = 1; n <= 6; n++) for (const b of SECOND) { if (b[0] === n) { expect(slowdown(n, b[0])).toBe(1); continue; } const k = slowdown(n, b[0]); expect(k * beat(n, b[0]) * 1e-15).toBeCloseTo(SHOWN_BEAT, 10); lo = Math.min(lo, k); hi = Math.max(hi, k); }
    expect(lo).toBeGreaterThan(2e14); expect(lo).toBeLessThan(4e14); expect(hi).toBeGreaterThan(1e16); expect(hi).toBeLessThan(1.5e16); expect(hi / lo).toBeGreaterThan(30);
  });
  it('dipole rule', () => { expect(dipole(0, 0, 1, 0)).toBe(true); expect(dipole(0, 0, 2, 0)).toBe(false); expect(dipole(1, 1, 2, -1)).toBe(false); });
  it('the card no longer makes the audited claims, in both languages', () => {
    const src = readFileSync(new URL('../../src/exhibits/quantum/orbitals.ts', import.meta.url), 'utf8');
    for (const bad of ['квадриллион', 'quadrillion', 'не пересекает', 'does not cross', 'так рождается свет', 'this is how light is born', 'Смесь двух', 'A mixture of two', 'neither shines nor collapses', 'атом не излучает и не падает', "'светит'", "'shines'"]) expect(src).not.toContain(bad);
    for (const good of ['когерентная суперпозиция', 'coherent superposition', 'статистическая смесь', 'statistical mixture', 'спонтанно', 'spontaneously', 'нулевой плотности вероятности', 'zero probability density', 'может излучить', 'can emit']) expect(src.toLowerCase()).toContain(good.toLowerCase());
  });
});
