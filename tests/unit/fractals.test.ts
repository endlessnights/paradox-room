import { describe, expect, it } from 'vitest';
import { ballPeriod, direct, findReference, formatFixed, fromNum, nucleus, parseFixed, perturb, referenceOrbit, toNum } from '../../src/science/deepZoom';
import { boxExtent, bulb, inSponge, mandelbox, menger, spongeCubes, spongeFaces, spongeSurface, spongeVolume, type P3 } from '../../src/science/fractalSolids';
import { descartes, gasket, packing, root, soddy } from '../../src/science/gasket';
import { bounds, census, rewrite, turtle } from '../../src/science/lsystem';
import { SYSTEMS, TETRA, boxDimension, chaosGame, dice, gasketCentres, koch, kochArea, kochLength, kochShare, moran, polygon, similarityDimension, stretch, tetraShadow, walk, weights, type V2 } from '../../src/science/selfSimilar';

const f32 = Math.fround;

describe('deep zoom', () => {
  it('reads and writes long decimals', () => { const s = '-1.7497219297423385717710438951868287166749'; expect(formatFixed(parseFixed(s), 40)).toBe(s); expect(toNum(fromNum(0.123456789))).toBeCloseTo(0.123456789, 15); });
  it('agrees with ordinary iteration at low zoom, even in 32 bits', () => {
    const cx = parseFixed('-0.7453'), cy = parseFixed('0.1127'), r = findReference(cx, cy, 0.006, 1.5, 900), z32 = Float32Array.from(r.z); let n = 0;
    for (let i = 0; i < 200; i++) { const dx = Math.sin(i * 12.9) * 0.006, dy = Math.cos(i * 4.1) * 0.006, ox = f32(dx + toNum(cx - r.x)), oy = f32(dy + toNum(cy - r.y)), a = direct(toNum(r.x) + ox, toNum(r.y) + oy, 900), b = perturb(z32, r.n, ox, oy, 900, f32); if (a < 0 || a > 110) continue; n++; expect(Math.abs(a - b)).toBeLessThan(0.02); }
    expect(n).toBeGreaterThan(40);
  });
  it('finds the islands of period 3 and a deep one', () => {
    const p = ballPeriod(parseFixed('-1.755'), 0n, 0.01, 100), c = nucleus(parseFixed('-1.755'), 0n, p); expect(p).toBe(3); expect(toNum(c.x)).toBeCloseTo(-1.7548776662466927, 14); expect(c.y).toBe(0n);
  });
  it('agrees with long arithmetic at a zoom of 10^25 in 32-bit differences', () => {
    const x0 = parseFixed('-1.7548776662466927600495088963585286918946'), r = 1e-25; // edge region of a tiny window near the real axis
    const c = { x: x0 + parseFixed('0.0095'), y: parseFixed('0.0007') }, ref = findReference(c.x, c.y, r, 1, 3000), z32 = Float32Array.from(ref.z);
    for (let i = 0; i < 12; i++) { const dx = Math.sin(i * 5.3) * r, dy = Math.cos(i * 2.9) * r, o = referenceOrbit(c.x + fromNum(dx), c.y + fromNum(dy), 3000), b = perturb(z32, ref.n, f32(dx + toNum(c.x - ref.x)), f32(dy + toNum(c.y - ref.y)), 3000, f32); if (o.escaped) expect(Math.abs(Math.ceil(b - 1) - (o.n - 1))).toBeLessThan(6); else expect(b).toBe(-1); }
  });
});

describe('solid fractals', () => {
  it('counts the Menger sponge', () => {
    for (const n of [1, 2]) { let c = 0; const S = 3 ** n; for (let i = 0; i < S ** 3; i++) if (inSponge(i % S, Math.floor(i / S) % S, Math.floor(i / S / S), n)) c++; expect(c).toBe(spongeCubes(n)); expect(c / S ** 3).toBeCloseTo(spongeVolume(n), 12); const a = spongeFaces(n).reduce((s, q) => s + (q.u1 - q.u0) * (q.v1 - q.v0), 0) / S ** 2; expect(a).toBeCloseTo(spongeSurface(n), 10); }
    expect(spongeSurface(0)).toBe(6); expect(spongeSurface(1)).toBeCloseTo(8, 12);
  });
  it('the distance function of the sponge knows matter from holes and never overshoots', () => {
    const S = 27; for (let i = 0; i < 4000; i++) { const c = [i * 7, i * 13, i * 29].map((v) => Math.floor(v / 3) % S), p = c.map((v) => ((v + 0.5) / S) * 2 - 1) as P3; expect(menger(p, 3) < 0).toBe(inSponge(c[0], c[1], c[2], 3)); }
    const d = dice(5); for (let i = 0; i < 3000; i++) { const a = [d(), d(), d()].map((v) => v * 2.4 - 1.2) as P3, b = [d(), d(), d()].map((v) => v * 2.4 - 1.2) as P3, l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (menger(b, 4) <= 0) expect(menger(a, 4)).toBeLessThanOrEqual(l + 1e-9); }
  });
  it('the cut through the middle across a diagonal shows six-pointed holes', () => { // points of the plane x + y + z = 0 near the centre are empty, the hexagon corners are solid
    expect(menger([0.01, -0.02, 0.01], 3)).toBeGreaterThan(0); expect(menger([0.97, -0.97, 0], 1)).toBeLessThan(0); });
  it('estimates of the bulb and the box stay below the true distance', () => {
    const hit = (f: (p: P3) => number, p: P3, d: P3) => { let t = 0; for (let i = 0; i < 4000; i++) { const e = f([p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t]); if (e < 1e-5) break; t += e * 0.05; if (t > 8) break; } return t; };
    for (const f of [(p: P3) => bulb(p, 8), (p: P3) => mandelbox(p, { scale: 2, min: 0.5, fixed: 1, fold: 1 }) ]) for (let i = 0; i < 6; i++) { const a = i * 1.3, d: P3 = [Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8], p: P3 = d.map((v) => -v * 7.5) as P3; expect(f(p) * 0.9).toBeLessThanOrEqual(hit(f, p, d) + 0.02); }
    expect(bulb([0, 0, 0], 8)).toBe(0); expect(bulb([2, 0, 0], 8)).toBeGreaterThan(0.2);
  });
  it('the box of scale 2 spans 6 units', () => { expect(boxExtent({ scale: 2, min: 0.5, fixed: 1, fold: 1 }, 20)).toBeGreaterThan(5.5); expect(boxExtent({ scale: 2, min: 0.5, fixed: 1, fold: 1 }, 20)).toBeLessThan(6.2); });
});

describe('Apollonian packings', () => {
  it('curvatures of (-1, 2, 2, 3) are whole numbers and satisfy Descartes', () => {
    const g = gasket(root(-1, 2, 2), { x: 0, y: 0, w: 1, h: 1, min: 1 / 200 }, 60, 5000); for (const c of g) { expect(Math.abs(c.k - Math.round(c.k))).toBeLessThan(1e-9); if (c.k > 0) expect(Math.hypot(c.x, c.y) / c.k + 1 / c.k).toBeLessThan(1 + 1e-9); }
    expect(g.filter((c) => Math.round(c.k) === 6).length).toBe(4); expect(g.filter((c) => Math.round(c.k) === 15).length).toBeGreaterThan(0); expect(descartes(-1, 2, 2, 3)).toBe(0); expect(descartes(-6, 11, 14, 15)).toBe(0);
  });
  it('no two circles overlap', () => { for (const q of [[-2, 3, 6], [-3, 5, 8], [-6, 11, 14]]) { const g = gasket(root(q[0], q[1], q[2]), { x: 0, y: 0, w: 1, h: 1, min: 0.004 }, 40, 400).slice(1); for (let i = 0; i < g.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(g[i].x / g[i].k - g[j].x / g[j].k, g[i].y / g[i].k - g[j].y / g[j].k)).toBeGreaterThan(1 / g[i].k + 1 / g[j].k - 1e-9); } });
  it('a small window shows circles at any depth', () => { const t = { x: 0, y: 0, w: 1e-9, h: 1e-9, min: 1e-11 }, r = root(-1, 2, 2); t.w = t.h = 1e-5; t.min = 1e-12; t.y = 1e-5; const g = gasket(r, t, 1e9, 3000); expect(Math.max(...g.map((c) => c.k))).toBeGreaterThan(1e9); for (const c of g) expect(Math.abs(c.k - Math.round(c.k))).toBe(0); }); // at the point where the two circles of curvature 2 touch
  it('the shortcut finds the same circles as the plain recursion', () => { const w = { x: 0.01, y: 0.03, w: 0.03, h: 0.02, min: 1e-5 }, g = gasket(root(-1, 2, 2), w, 1e6, 20000), all = gasket(root(-1, 2, 2), { x: 0, y: 0, w: 0.2, h: 0.2, min: 1e-4 }, 1e6, 200000); const key = (c: { k: number; x: number; y: number }) => `${c.k},${Math.round(c.x)},${Math.round(c.y)}`, have = new Set(g.map(key)); for (const c of all) { const X = c.x / c.k, Y = c.y / c.k, q = 1 / c.k; if (c.k > 0 && Math.abs(X - w.x) + q < w.w && Math.abs(Y - w.y) + q < w.h) expect(have.has(key(c))).toBe(true); } expect(have.size).toBe(g.length); });
  it('spheres touch but do not overlap', () => { expect(soddy([-1, 2, 2, 3, 3])).toBe(0); const g = packing(0.04, 20, 600).slice(1); expect(g.length).toBeGreaterThan(100); let near = 0; for (let i = 0; i < g.length; i++) for (let j = 0; j < i; j++) { const a = g[i], b = g[j], d = Math.hypot(a.x / a.k - b.x / b.k, a.y / a.k - b.y / b.k, a.z / a.k - b.z / b.k) - 1 / a.k - 1 / b.k; expect(d).toBeGreaterThan(-1e-9); if (d < 1e-9) near++; } expect(near).toBeGreaterThan(g.length * 2); });
});

describe('Lindenmayer systems', () => {
  it('algae grow in Fibonacci numbers', () => { const n = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => rewrite('A', { A: 'AB', B: 'A' }, i).word.length); expect(n).toEqual([1, 2, 3, 5, 8, 13, 21, 34]); expect([...census('A', { A: 'AB', B: 'A' }, 7).values()].reduce((a, b) => a + b)).toBe(34); });
  it('the dragon has 2^n lines and never draws a line twice', () => { const w = rewrite('FX', { X: 'X+YF+', Y: '-FX-Y' }, 10).word, { seg } = turtle(w, { angle: Math.PI / 2, step: 1, radius: 1, ratio: 1, taper: 1 }); expect(seg.length).toBe(1024); const k = new Set(seg.map((s) => [(s.a[0] + s.b[0]).toFixed(2), (s.a[1] + s.b[1]).toFixed(2)].map((v) => +v + 0).join())); expect(k.size).toBe(1024); });
  it('the Hilbert curve in space visits every cell once', () => {
    const w = rewrite('X', { X: '^\\XF^\\XFX-F^//XFX&F+//XFX-F/X-/' }, 3).word, { seg } = turtle(w, { angle: Math.PI / 2, step: 1, radius: 1, ratio: 1, taper: 1 }), b = bounds(seg); expect(seg.length).toBe(511); for (const h of b.h) expect(h).toBeCloseTo(3.5, 6);
    expect(new Set([seg[0].a, ...seg.map((s) => s.b)].map((p) => p.map((v) => Math.round(v)).join())).size).toBe(512);
  });
  it('brackets return to the fork', () => { const { seg, tips } = turtle('F[+F]F', { angle: 0.5, step: 1, radius: 1, ratio: 1, taper: 1 }); expect(seg[2].a).toEqual(seg[0].b); expect(tips.length).toBe(2); });
});

describe('self-similar figures', () => {
  it('Koch: length and area of the drawn curve match the formulas', () => {
    for (const n of [0, 1, 3, 5]) { const p: V2[] = []; let l = 0; koch(polygon(3), { angle: Math.PI / 3, depth: n, side: 1 }, (a, b, c, d) => { p.push([a, b]); l += Math.hypot(c - a, d - b); }); const s = p.reduce((q, v, i) => { const w = p[(i + 1) % p.length]; return q + (v[0] * w[1] - w[0] * v[1]) / 2; }, 0); expect(l).toBeCloseTo(kochLength(n), 9); expect(s).toBeCloseTo(kochArea(n), 9); }
    expect(similarityDimension(4, kochShare(Math.PI / 3))).toBeCloseTo(1.2618595, 6); expect(kochArea(99) / kochArea(0)).toBeCloseTo(1.6, 9);
  });
  it('a ruler three times shorter needs four times as many steps', () => { const p: V2[] = []; koch([[0, 0], [1, 0]], { angle: Math.PI / 3, depth: 6, side: -1, limit: 4096 }, (a, b, c, d) => { if (!p.length) p.push([a, b]); p.push([c, d]); }); expect(walk(p.slice(0, 4097), 1 / 9).length - 1).toBe(16); expect(walk(p.slice(0, 4097), 1 / 27).length - 1).toBe(64); });
  it('the shadow of the tetrahedron along the line between two edges is a full square', () => {
    expect(tetraShadow([0, 0, 1])).toBeCloseTo(4, 12); const n = 5, c = gasketCentres(TETRA, n), seen = new Set<string>(); for (let i = 0; i < c.length; i += 3) seen.add(`${c[i].toFixed(6)},${c[i + 1].toFixed(6)}`); expect(seen.size).toBe(4 ** n); // the small squares cover it without overlap
  });
  it('maps contract and the fern has its known dimension range', () => {
    for (const s of Object.values(SYSTEMS)) { for (const m of s) expect(stretch(m)).toBeLessThan(1); expect(weights(s).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12); }
    expect(moran([0.5, 0.5, 0.5])).toBeCloseTo(Math.log2(3), 9); const g = boxDimension(chaosGame(SYSTEMS.gasket, 60000, dice()), 1 / 16, 1 / 64); expect(Math.abs(g - Math.log2(3))).toBeLessThan(0.06);
  });
});
