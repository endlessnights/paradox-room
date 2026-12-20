import { describe, expect, it } from 'vitest';
import { Metronomes, SpringRow } from '../../src/science/coupled';

describe('springs between pendulums', () => {
  it('two pendulums hand the swing over in half a beat', () => {
    const p = new SpringRow(2); p.linear = true; p.a[0] = 0.1; const e = p.own(0), h = 1 / 2000; for (let t = 0; t < p.beat / 2; t += h) p.step(h); expect(p.own(1) / e).toBeGreaterThan(0.97); for (let t = 0; t < p.beat / 2; t += h) p.step(h); expect(p.own(0) / e).toBeGreaterThan(0.97);
  });
  it('normal modes: in phase keeps the free frequency, opposite is faster', () => { for (const [q, w] of [[1, Math.sqrt(12)], [-1, Math.sqrt(12 + 1.2)]]) { const p = new SpringRow(2); p.linear = true; p.a[0] = 0.1; p.a[1] = 0.1 * q; const h = 1 / 8000, T = (2 * Math.PI) / w; for (let i = 0; i < Math.round(T / h); i++) p.step(h); expect(p.a[0]).toBeCloseTo(0.1, 4); } });
  it('energy is conserved', () => { const p = new SpringRow(12); p.a[0] = 1; const e = p.energy(); for (let i = 0; i < 60000; i++) p.step(1 / 1000); expect(Math.abs(p.energy() / e - 1)).toBeLessThan(1e-4); });
});
describe('metronomes', () => {
  const make = (locked: boolean) => { const f = [6.28, 6.3, 6.26, 6.29, 6.27], m = new Metronomes(5, f); m.locked = locked; [0.5, -0.4, 0.1, -0.2, 0.35].forEach((v, i) => { m.a[i] = v; m.v[i] = (i % 2 ? 1 : -1) * 2; }); return m; };
  it('synchronise on a rolling board and not on a fixed one', () => { const run = (m: Metronomes) => { let s = 0; for (let i = 0; i < 120000; i++) { m.step(1 / 800); if (i > 100000) s += m.order() / 20000; } return s; }; expect(run(make(false))).toBeGreaterThan(0.95); const l = make(true); expect(run(l)).toBeLessThan(0.95); });
  it('keep a steady swing', () => { const m = make(false); let top = 0; for (let i = 0; i < 80000; i++) { m.step(1 / 800); if (i > 60000) top = Math.max(top, Math.abs(m.a[2])); } expect(top).toBeGreaterThan(0.5); expect(top).toBeLessThan(1.4); });
});
