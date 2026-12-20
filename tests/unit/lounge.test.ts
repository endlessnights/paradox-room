import { describe, expect, it } from 'vitest';
import { amplitude, plane, step, turnHours, turnRate, turned, type Bob } from '../../src/science/foucault';
import { partials } from '../../src/science/shepard';
describe('Foucault pendulum', () => {
  it('needs a day at the pole and 32 hours in Switzerland', () => { expect(turnHours(90)).toBeCloseTo(23.934, 2); expect(turnHours(47.4)).toBeCloseTo(32.5, 1); expect(turnHours(0)).toBe(Infinity); });
  it('the plane turns clockwise in the north at the predicted rate and swings keep their size', () => {
    const w0 = 0.84, w = turnRate(50, 500); let b: Bob = { x: 1.8, y: 0, vx: 0, vy: 0 }; const T = 60; for (let i = 0; i < T * 120; i++) b = step(b, w0, w, 0, 1 / 120);
    let d = plane(b, w0) - Math.PI - w * T; d -= Math.PI * Math.round(d / Math.PI); expect(Math.abs(d)).toBeLessThan(0.03); expect(amplitude(b, w0)).toBeCloseTo(1.8, 2);
  });
  it('agrees with a direct integration of the Coriolis force', () => {
    const w0 = 0.84, w = -0.02, h = 1e-4; let a: Bob = { x: 1, y: 0.2, vx: 0, vy: 0.3 }, b = { ...a }; for (let i = 0; i < 1000; i++) a = step(a, w0, w, 0, 0.005);
    for (let i = 0; i < 50000; i++) { b.vx += (-w0 * w0 * b.x - 2 * w * b.vy) * h; b.vy += (-w0 * w0 * b.y + 2 * w * b.vx) * h; b.x += b.vx * h; b.y += b.vy * h; } expect(a.x).toBeCloseTo(b.x, 2); expect(a.y).toBeCloseTo(b.y, 2);
  });
});
describe('Shepard tone', () => { it('is the same after an octave and silent at the ends', () => { const a = partials(0.3), b = partials(1.3); a.forEach((x, i) => expect(b[i].f).toBeCloseTo(x.f, 6)); expect(partials(0)[0].a).toBeLessThan(0.01); expect(partials(0.999)[8].a).toBeLessThan(0.01); }); });

describe('the pendulum while nobody looks', () => {
  it('turning the swing at once gives what the steps would have given', () => {
    const w0 = 2, w = turnRate(50, 800); let b: Bob = { x: 1, y: 0, vx: 0, vy: 0 }; const period = (2 * Math.PI) / w0, n = 4000, T = period * 10; const start = { ...b };
    for (let i = 0; i < n; i++) b = step(b, w0, w, 0, T / n); const q = turned(start, w * T), d = Math.abs(Math.sin(plane(b, w0) - plane(q, w0))); expect(Math.abs(Math.sin(w * T))).toBeGreaterThan(0.1); expect(d).toBeLessThan(0.02);
  });
});
