import { describe, expect, it } from 'vitest';
import { G, jetPoint, nozzleBend, torricelli, traceJet } from '../../src/science/lightguide';
import { criticalAngle } from '../../src/science/rays2d';

const base = { v: 1.6, r0: 0.01, fall: 0.68, index: 1.333, angle: 0 }, sum = (a: Float32Array) => a.reduce((s, v) => s + v, 0);
describe('light in a falling jet', () => {
  it('free fall, Torricelli and the narrowing of the jet', () => { expect(torricelli(0.2)).toBeCloseTo(Math.sqrt(0.4 * G), 12); const p = jetPoint(2, 0.01, 0.3); expect(p.x).toBeCloseTo(0.6, 12); expect(p.y).toBeCloseTo(-0.5 * G * 0.09, 12); expect(p.r ** 2 * Math.hypot(2, G * 0.3)).toBeCloseTo(0.0001 * 2, 12); });
  it('keeps the books: leaks plus delivered light equal the input', () => { for (const v of [0.5, 1, 2]) for (const angle of [-0.4, 0, 0.3]) for (const index of [1.1, 1.333, 1.6]) { const r = traceJet({ ...base, v, angle, index }); expect(sum(r.up) + sum(r.down) + r.out).toBeCloseTo(1, 4); } });
  it('a fast jet guides more light than a slow one, a denser liquid more than a thin one', () => { const at = (o: object) => traceJet({ ...base, ...o }).inside[40]; expect(at({ v: 2.2 })).toBeGreaterThan(0.95); expect(at({ v: 2.2 })).toBeGreaterThan(at({ v: 0.5 }) + 0.2); expect(at({ v: 1, index: 1.5 })).toBeGreaterThan(at({ v: 1, index: 1.08 }) + 0.2); });
  it('nothing leaks while every hit is flatter than the critical angle', () => { const r = traceJet({ ...base, v: 2.6, r0: 0.004, fall: 0.1 }); expect(r.flattest).toBeGreaterThan(criticalAngle(1.333, 1)); expect(r.out).toBeCloseTo(1, 6); expect(nozzleBend(2.6)).toBeGreaterThan(0.6); });
  it('a light leak obeys Snell: the direction stays a unit vector', () => { for (const l of traceJet({ ...base, v: 0.6 }).leaks) expect(Math.hypot(l.dx, l.dy)).toBeCloseTo(1, 6); });
});
