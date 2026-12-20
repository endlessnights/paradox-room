import { describe, expect, it } from 'vitest';
import { advance, amplitude, crossing, drive, envelope, plane, step, turnRate, turned, type Bob, type Drive } from '../../src/science/foucault';

// the pendulum of the south hall
const LEN = 15.2, W0 = Math.sqrt(9.81 / LEN), AMP = 1.75, DAMP = 0.0022, DRIVE: Drive = { target: AMP, rate: 0.05, floor: 0.15, weak: 0.4 };
/** What the exhibit does frame by frame: four exact substeps a frame, the drive after each. */
const frames = (b: Bob, w: number, T: number, d: Drive | null, fps = 60): Bob => { const n = Math.round(T * fps), h = T / n / 4; for (let i = 0; i < n; i++) for (let s = 0; s < 4; s++) { b = step(b, W0, w, DAMP, h); if (d) b = drive(b, W0, d, h); } return b; };
const close = (a: Bob, b: Bob, tol: number) => { expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(tol); expect(Math.hypot(a.vx - b.vx, a.vy - b.vy) / W0).toBeLessThan(tol); };
const angle = (a: number, b: number) => { let d = a - b; d -= Math.PI * Math.round(d / Math.PI); return Math.abs(d); };

describe('Foucault pendulum after a pause', () => {
  for (const lat of [0, 47, -33, 90, -90]) for (const push of [true, false]) it(`at latitude ${lat}°, drive ${push ? 'on' : 'off'}: one jump equals the frames it replaces`, () => {
    const w = turnRate(lat, 400), d = push ? DRIVE : null, b0: Bob = { x: AMP, y: 0, vx: 0, vy: 0 };
    for (const T of [3.3, 47.9, 431.7]) { const a = advance(b0, W0, w, DAMP, T, d), f = frames(b0, w, T, d); close(a, f, 2e-3); expect(amplitude(a, W0)).toBeCloseTo(amplitude(f, W0), 3); expect(angle(plane(a, W0), plane(f, W0))).toBeLessThan(1e-3); }
  });
  it('phase and position are carried along, not only the plane: the old rotation alone is wrong', () => {
    const w = turnRate(47, 400), b0: Bob = { x: AMP, y: 0, vx: 0, vy: 0 }, T = 47.9, f = frames(b0, w, T, DRIVE), old = turned(b0, w * T);
    expect(Math.hypot(old.x - f.x, old.y - f.y)).toBeGreaterThan(0.5); close(advance(b0, W0, w, DAMP, T, DRIVE), f, 2e-3);
  });
  it('on the equator the plane stays, the swing goes on; at the poles it turns once a sidereal day, opposite ways', () => {
    const b0: Bob = { x: AMP, y: 0, vx: 0, vy: 0 }, T = 1000.3, e = advance(b0, W0, 0, DAMP, T, DRIVE); expect(angle(plane(e, W0), 0)).toBeLessThan(1e-9); expect(e.x).toBeCloseTo(amplitude(e, W0) * Math.cos(W0 * T), 6);
    for (const lat of [90, -90]) { const w = turnRate(lat, 1), a = advance(b0, W0, w, 0, 86164.1 / 4, null); expect(angle(plane(a, W0), Math.sign(-lat) * Math.PI / 2)).toBeLessThan(1e-3); expect(amplitude(a, W0)).toBeCloseTo(AMP, 6); }
  });
  it('without the drive it is the exact damped motion; jumps add up', () => {
    const w = turnRate(52, 900), b: Bob = { x: 1.2, y: -0.3, vx: 0.05, vy: 0.2 }; const a = advance(b, W0, w, DAMP, 812.4, null), s = step(b, W0, w, DAMP, 812.4); close(a, s, 1e-9);
    for (const d of [null, DRIVE]) close(advance(advance(b, W0, w, DAMP, 300, d), W0, w, DAMP, 512.4, d), advance(b, W0, w, DAMP, 812.4, d), 1e-9);
  });
  it('the drive settles the swing where the frames settle it, from a small and from a wide swing; below its floor it gives up', () => {
    const A = (DRIVE.rate * AMP) / (DRIVE.rate + DAMP); expect(envelope(1.95, 1e5, DAMP, DRIVE)).toBeCloseTo(A, 9); expect(envelope(0.2, 1e5, DAMP, DRIVE)).toBeCloseTo(A, 9);
    for (const A0 of [0.2, 0.6, 1.95]) { const f = frames({ x: A0, y: 0, vx: 0, vy: 0 }, 0, 120, DRIVE); expect(envelope(A0, 120, DAMP, DRIVE)).toBeCloseTo(amplitude(f, W0), 2); }
    expect(envelope(0.1, 100, DAMP, DRIVE)).toBeCloseTo(0.1 * Math.exp(-0.22), 9); expect(envelope(1, 100, DAMP, null)).toBeCloseTo(Math.exp(-0.22), 9);
  });
  it('a wide swing narrows below the pins after a while', () => { const t = crossing(1.95, 600, DAMP, DRIVE, 1.775); expect(t).not.toBeNull(); expect(envelope(1.95, t!, DAMP, DRIVE)).toBeCloseTo(1.775, 6); expect(crossing(1.7, 600, DAMP, DRIVE, 1.775)).toBeNull(); });
  it('hours of pause stay finite and exact in phase', () => { const w = turnRate(47, 2000), a = advance({ x: AMP, y: 0, vx: 0, vy: 0 }, W0, w, DAMP, 3 * 3600 * 4, DRIVE); for (const v of [a.x, a.y, a.vx, a.vy]) expect(Number.isFinite(v)).toBe(true); expect(amplitude(a, W0)).toBeCloseTo((DRIVE.rate * AMP) / (DRIVE.rate + DAMP), 6); });
});
