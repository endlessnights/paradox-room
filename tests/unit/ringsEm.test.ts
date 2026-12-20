import { describe, expect, it } from 'vitest';
import { jones, project, received } from '../../src/science/emWave';
import { advanceRings, ellip, impulse, loopVelocity, type Ring } from '../../src/science/vortexRing';

describe('vortex rings', () => {
  it('elliptic integrals', () => { expect(ellip(0.5)[0]).toBeCloseTo(1.85407, 3); expect(ellip(0.5)[1]).toBeCloseTo(1.35064, 3); });
  it('flow in the middle of a ring is g / 2r', () => { expect(loopVelocity({ x: 0, r: 0.2, g: 1, a: 1e-4 }, 0, 1e-4)[0]).toBeCloseTo(2.5, 2); });
  it('two equal rings leapfrog and keep their impulse', () => { const s: Ring[] = [{ x: 0, r: 0.14, g: 0.2, a: 0.02 }, { x: 0.12, r: 0.14, g: 0.2, a: 0.02 }], p = impulse(s); let swaps = 0, lead = s[1].x > s[0].x; for (let i = 0; i < 6000; i++) { advanceRings(s, 1 / 600); const l = s[1].x > s[0].x; if (l !== lead) { swaps++; lead = l; } } expect(swaps).toBeGreaterThan(1); expect(impulse(s) / p).toBeCloseTo(1, 1); });
  it('head-on rings spread', () => { const s: Ring[] = [{ x: -0.3, r: 0.14, g: 0.2, a: 0.02 }, { x: 0.3, r: 0.14, g: -0.2, a: 0.02 }]; for (let i = 0; i < 1500; i++) advanceRings(s, 1 / 600); expect(s[0].r).toBeGreaterThan(0.2); });
});
describe('electromagnetic wave', () => {
  it('Malus and circular light', () => { expect(received(jones(0, 0), Math.PI / 3)).toBeCloseTo(0.25); expect(received(jones(Math.PI / 4, Math.PI / 2), 0.7)).toBeCloseTo(0.5); expect(project(jones(Math.PI / 4, 0), Math.PI / 4).amp).toBeCloseTo(1); });
});
