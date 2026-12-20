import { describe, expect, it } from 'vitest';
import { lodger, room } from '../../src/science/hilbert';
describe("Hilbert's hotel", () => {
  it('never puts two guests into one room', () => { for (const p of ['primes', 'diagonal'] as const) { const seen = new Set<number>(); for (let m = 0; m < 12; m++) for (let n = 1; n < 10; n++) { const r = room(p, m, n); expect(seen.has(r)).toBe(false); seen.add(r); expect(lodger(p, r)).toEqual({ bus: m, seat: n }); } } });
  it('fills every room with the diagonal plan and leaves gaps with primes', () => { for (let r = 1; r < 400; r++) { const g = lodger('diagonal', r)!; expect(room('diagonal', g.bus, g.seat)).toBe(r); } expect([1, 6, 10, 12].map((r) => lodger('primes', r))).toEqual([null, null, null, null]); });
});
