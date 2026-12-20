import { describe, expect, it } from 'vitest';
import { brewster, coherentSum, criticalAngle, fresnel, gratingSine, halfDisc, indexOf, lensMaker, lensShape, malus, place, polygon, prismMinimum, prismOutline, ray, rod, snell, trace, type Ray, type ScreenHit, type Surface } from '../../src/science/rays2d';

const deg = Math.PI / 180;
const last = (r: Ray[], s: Surface[], partial = false) => { let d = 0, p = [0, 0]; trace(r, s, { partial, segment: (x, y, X, Y) => { d = Math.atan2(Y - y, X - x); p = [x, y]; } }); return { d, p }; };

describe('glass and surfaces', () => {
  it('matches catalogue indices', () => {
    expect(indexOf('bk7', 587.6)).toBeCloseTo(1.5168, 4); expect(indexOf('sf10', 587.6)).toBeCloseTo(1.72825, 4); expect(indexOf('silica', 587.6)).toBeCloseTo(1.4585, 4); expect(indexOf('water', 589)).toBeCloseTo(1.333, 3); expect(indexOf('diamond', 589)).toBeCloseTo(2.417, 2);
  });
  it('Snell, critical and Brewster angles', () => {
    expect(snell(1, 1.5, 30 * deg) / deg).toBeCloseTo(19.471, 3); expect(criticalAngle(1.5, 1) / deg).toBeCloseTo(41.81, 2); expect(Number.isNaN(snell(1.5, 1, 45 * deg))).toBe(true);
    expect(fresnel(1, 1.5, Math.cos(brewster(1, 1.5))).Rp).toBeCloseTo(0, 12); expect(fresnel(1, 1.5, 1).Rs).toBeCloseTo(0.04, 12); expect(fresnel(1.5, 1, Math.cos(50 * deg)).tir).toBe(true);
  });
  it('grating equation and Malus', () => { expect(gratingSine(0, 1, 500, 600)).toBeCloseTo(0.3, 12); expect(Number.isNaN(gratingSine(0, 2, 700, 1000))).toBe(true); expect(malus(1, 60 * deg)).toBeCloseTo(0.25, 12); });
});

describe('ray tracer', () => {
  it('a prism at the symmetric position gives the minimum deviation', () => {
    const n = indexOf('sf10', 589.3), m = prismMinimum(n, 60 * deg), P = polygon(prismOutline(0.2), 'sf10');
    const go = (extra: number) => { const a = -m.deviation / 2 + extra; return last([ray(-0.05 - Math.cos(a), -0.2 / (4 * Math.sqrt(3)) - Math.sin(a), a, 589.3)], P).d - a; };
    expect(go(0)).toBeCloseTo(m.deviation, 8); expect(go(0.05)).toBeGreaterThan(m.deviation); expect(go(-0.05)).toBeGreaterThan(m.deviation);
  });
  it('a traced lens focuses where the lens maker says', () => {
    for (const f of [0.5, 0.25]) { const l = lensShape(f, 0.07, 0.006, 'bk7'), e = last([ray(-1, 0.002, 0, 587.6)], l.surfaces), x = e.p[0] - e.p[1] / Math.tan(e.d), bfd = f * (1 - ((indexOf('bk7', 587.6) - 1) * l.thick) / (indexOf('bk7', 587.6) * l.radius)); expect(x - l.thick / 2).toBeCloseTo(bfd, 3); }
    const c = lensShape(-0.4, 0.07, 0.008, 'bk7'), e = last([ray(-1, 0.002, 0, 587.6)], c.surfaces); expect(e.p[0] - e.p[1] / Math.tan(e.d)).toBeCloseTo(-0.4, 1);
    expect(lensMaker(1.5, 0.5, -0.5)).toBeCloseTo(0.5, 12);
  });
  it('half disc: total reflection beyond the critical angle', () => {
    const d = halfDisc(0.1, 'bk7'), ac = criticalAngle(indexOf('bk7', 589), 1), out = (a: number) => { let refl = 0, pass = 0; trace([ray(-Math.cos(a), -Math.sin(a), a, 589)], d.surfaces, { partial: true, segment: (_x, _y, X, _Y, i) => { if (Math.hypot(X, _Y) > 3) { if (X > 0) pass += i; else refl += i; } } }); return { refl, pass }; };
    expect(out(ac + 0.01).pass).toBe(0); expect(out(ac - 0.03).pass).toBeGreaterThan(0.3); expect(out(ac + 0.01).refl).toBeGreaterThan(0.85);
  });
  it('energy is conserved at glass', () => { let sum = 0; trace([ray(-1, 0.01, 0.1, 550)], polygon([[-0.1, -0.2], [0.1, -0.2], [0.1, 0.2], [-0.1, 0.2]], 'bk7'), { min: 1e-9, segment: (_a, _b, X, Y, i) => { if (Math.hypot(X, Y) > 3) sum += i; } }); expect(sum).toBeCloseTo(1, 6); });
  it('a bent rod keeps the light inside', () => {
    const f = rod([[0.1, 0], [0.4, 1.2], [0.4, -1.2], [0.1, 0]], 0.012, 'bk7'); let out = 0, n = 0; trace([ray(-0.1, 0.002, 0.05, 589)], f.surfaces, { partial: false, segment: (x, y, X, Y, i) => { n++; if (Math.hypot(X - x, Y - y) > 3 && Math.hypot(x - f.end[0], y - f.end[1]) < 0.013) out += i; } });
    expect(n).toBeGreaterThan(8); expect(out).toBeGreaterThan(0.85); expect(f.end[2]).toBeCloseTo(0, 12);
  });
  it('three polarisers let light through, two crossed ones do not', () => {
    const P = (x: number, axis: number): Surface => ({ kind: 'polar', a: [x, -1], b: [x, 1], axis }), through = (s: Surface[]) => { let i = 0; trace([ray(-1, 0, 0, 550)], s, { min: 1e-6, segment: (_x, _y, X, _Y, v) => { if (X > 3) i = v; } }); return i; };
    expect(through([P(0, 0), P(0.2, 90 * deg)])).toBeCloseTo(0, 9); expect(through([P(0, 0), P(0.1, 45 * deg), P(0.2, 90 * deg)])).toBeCloseTo(0.125 * 0.94 ** 3, 6);
  });
  it('two arms interfere on the screen', () => {
    const run = (d: number) => { const hits: ScreenHit[] = [], m = (a: [number, number], b: [number, number]): Surface => ({ kind: 'mirror', a, b });
      trace([ray(-1, 0, 0, 633)], [{ kind: 'split', a: [-0.05, -0.05], b: [0.05, 0.05] }, m([0.5 + d, 0.1], [0.5 + d, -0.1]), m([0.1, 0.5], [-0.1, 0.5]), m([-0.1, -0.5], [0.1, -0.5]), { kind: 'screen', a: [-2, -0.3], b: [2, -0.3] }], { hit: (h) => hits.push(h) }); return hits; };
    const h = run(0); expect(h.length).toBeGreaterThan(0); void coherentSum(h);
    const two: ScreenHit[] = [{ id: 0, s: 0.5, i: 0.25, nm: 600, opl: 1, src: 0, from: 0 }, { id: 0, s: 0.5, i: 0.25, nm: 600, opl: 1 + 300e-9, src: 0, from: 0 }]; expect(coherentSum(two)[0].i).toBeCloseTo(0, 6); two[1].opl = 1 + 600e-9; expect(coherentSum(two)[0].i).toBeCloseTo(1, 6);
  });
  it('place() turns a component', () => { const s = place({ kind: 'mirror', a: [0, -1], b: [0, 1] }, 2, 0, Math.PI / 4); expect(s.a![0]).toBeCloseTo(2 + Math.SQRT1_2, 9); });
});
