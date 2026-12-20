import { describe, expect, it } from 'vitest';
import { LIFE_RULES, PATTERNS, complementRule, mirrorRule, parseRle, parseRule, stamp, stepElementary, stepLife } from '../../src/science/automata';

const rows = (rule: number, n: number, w = 2 * n + 1) => { let a = new Uint8Array(w), b = new Uint8Array(w); a[w >> 1] = 1; const out = [a.slice()]; for (let i = 1; i < n; i++) { stepElementary(rule, a, b); [a, b] = [b, a]; out.push(a.slice()); } return out; };
const life = (pattern: string, gens: number, n = 64, rule: string = LIFE_RULES.life) => { let a = new Uint8Array(n * n), b = new Uint8Array(n * n), pop = 0; stamp(a, n, n, pattern, n / 2, n / 2); const first = a.slice(), r = parseRule(rule); for (let i = 0; i < gens; i++) { pop = stepLife(r, a, b, n, n); [a, b] = [b, a]; } return { a, first, pop }; };
describe('elementary automata', () => {
  it('rule 30: middle column of Wolfram', () => { expect(rows(30, 32).map((r) => r[r.length >> 1]).join('')).toBe('11011100110001011001001110101110'); });
  it('rule 90 is the Sierpinski triangle', () => { rows(90, 64).forEach((r, i) => expect(r.reduce((s, v) => s + v, 0)).toBe(2 ** [...i.toString(2)].filter((c) => c === '1').length)); });
  it('rule 110 grows only to one side', () => { const R = rows(110, 40), c = R[0].length >> 1; for (const r of R) for (let i = c + 1; i < r.length; i++) expect(r[i]).toBe(0); expect(R[3].slice(c - 3, c + 1).join('')).toBe('1101'); });
  it('rule 184 keeps the number of cars', () => { let a = Uint8Array.from({ length: 101 }, (_, i) => (i * 7919) % 5 < 2 ? 1 : 0), b = new Uint8Array(101); const n = a.reduce((s, v) => s + v, 0); for (let i = 0; i < 200; i++) { stepElementary(184, a, b); [a, b] = [b, a]; expect(a.reduce((s, v) => s + v, 0)).toBe(n); } });
  it('mirror and complement', () => { expect(mirrorRule(110)).toBe(124); expect(complementRule(110)).toBe(137); expect(mirrorRule(complementRule(110))).toBe(193); expect(mirrorRule(90)).toBe(90); });
});
describe('Life family', () => {
  it('a glider moves by one cell diagonally in four generations', () => { const { a, first } = life(PATTERNS.glider, 4); for (let y = 0; y < 63; y++) for (let x = 0; x < 63; x++) expect(a[(y + 1) * 64 + x + 1]).toBe(first[y * 64 + x]); });
  it('pulsar has period 3, pentadecathlon 15', () => { for (const [p, T] of [[PATTERNS.pulsar, 3], [PATTERNS.pentadeca, 15]] as const) { const { a, first } = life(p, T); expect(a).toEqual(first); expect(life(p, 1).a).not.toEqual(first); } });
  it('the gun shoots one glider every 30 generations', () => { expect(parseRle(PATTERNS.gun).cells.length).toBe(36); expect(life(PATTERNS.gun, 30, 128).pop).toBe(41); expect(life(PATTERNS.gun, 60, 128).pop).toBe(46); });
  it('R-pentomino has 116 cells after 1103 generations', () => { expect(life(PATTERNS.rpentomino, 1103, 620).pop).toBe(116); });
  it('diehard dies after 130 generations', () => { expect(life(PATTERNS.diehard, 129).pop).toBeGreaterThan(0); expect(life(PATTERNS.diehard, 130).pop).toBe(0); });
  it('HighLife has a replicator', () => { const n = parseRle(PATTERNS.replicator).cells.length; expect(life(PATTERNS.replicator, 12, 96, LIFE_RULES.highlife).pop).toBe(2 * n); });
  it('Day and Night does not care about colour', () => { const n = 32, r = parseRule(LIFE_RULES.daynight), a = Uint8Array.from({ length: n * n }, (_, i) => ((i * 2654435761) >>> 13) & 1), na = a.map((v) => 1 - v), o = new Uint8Array(n * n), p = new Uint8Array(n * n); stepLife(r, a, o, n, n); stepLife(r, na, p, n, n); p.forEach((v, i) => expect(v).toBe(1 - o[i])); });
});
