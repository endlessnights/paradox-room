import { describe, expect, it } from 'vitest';
import { boxFaces, carve, clip, corners, depthPull, eyeAt, iso, project, pull, sightCone, sightMap, stairPlan, stairView, sub, tribar, tribarPath, tribarRamp, volume, type P3 } from '../../src/science/perspective';

const eye = eyeAt([0.3, 1.66, 3.2], [0, 1.4, 0]), near = (a: number[], b: number[], e = 1e-9) => a.forEach((x, i) => expect(Math.abs(x - b[i])).toBeLessThan(e));
describe('lines of sight', () => {
  it('the drawing is seen unchanged from the eye, for any depth factor', () => {
    for (const k of [0, 0.4, 1, 1.7]) { const M = sightMap(eye, 3, k); for (const q of [[0.4, -0.3, 0.5], [-0.8, 0.6, -0.9]] as P3[]) near(project(eye, M(...q)).slice(0, 2), [q[0] / 3, q[1] / 3]); }
  });
  it('keeps straight lines straight', () => {
    const M = sightMap(eye, 3, 0.8), a = M(-1, 0.2, -0.5), b = M(0, 0.1, 0.1), c = M(1, 0, 0.7), u = sub(b, a), v = sub(c, a);
    near([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], [0, 0, 0]);
  });
  it('pull keeps the image and moves the depth', () => {
    const { g, c } = depthPull(1.5, 10, 4), f = pull(eye.e, [0, 0, -g], c), p: P3 = [0.5, 2, 3.2 - 10], q: P3 = [1, 0, 3.2 - 1.5];
    near(project(eye, f(p)).slice(0, 2), project(eye, p).slice(0, 2)); near([f(p)[2]], [3.2 - 4]); near(f(q), q);
  });
});
describe('convex cuts', () => {
  it('clip and carve conserve volume', () => {
    const b = boxFaces([0, 0, 0], [1, 2, 3]); expect(volume(b)).toBeCloseTo(6); expect(volume(clip(b, { n: [1, 0, 0], d: 0.25 }))).toBeCloseTo(1.5);
    const region = boxFaces([0.25, 0.5, -1], [0.75, 1, 4]), planes = [{ n: [1, 0, 0] as P3, d: 0.75 }, { n: [-1, 0, 0] as P3, d: -0.25 }, { n: [0, 1, 0] as P3, d: 1 }, { n: [0, -1, 0] as P3, d: -0.5 }];
    void region; expect(carve(b, planes).reduce((s, x) => s + volume(x), 0)).toBeCloseTo(6 - 0.5 * 0.5 * 3);
  });
  it('a cone cut opens the view to what lies behind', () => {
    const far = boxFaces([-0.05, 0, -1], [0.05, 3, -0.9]), rail = boxFaces([-1, 1.3, 0.5], [1, 1.4, 0.6]), parts = carve(rail, sightCone(eye, corners(far)));
    expect(parts.length).toBeGreaterThan(1);
    const edge = corners(far).map((p) => project(eye, p)[0]), lo = Math.min(...edge), hi = Math.max(...edge);
    for (const s of parts) { const u = corners(s).map((p) => project(eye, p)[0]); expect(Math.max(...u) < lo + 4e-3 || Math.min(...u) > hi - 4e-3).toBe(true); }
  });
});
describe('impossible triangle', () => {
  const n = 6;
  it('start and end coincide in the drawing and lie apart in depth', () => { const a = iso([0, 0, 0]), b = iso([n, n, n]); near(a.slice(0, 2), b.slice(0, 2)); expect(b[2] - a[2]).toBeCloseTo(Math.sqrt(3) * n); });
  it('coincides from the eye, not from elsewhere', () => {
    const M = sightMap(eye, 3, 0.5), q = (p: P3) => { const [u, v, w] = iso(p); return M(u * 0.2, v * 0.2, (w - 5) * 0.2); }, a = q([0, 0, 0]), b = q([n, n, n]); near(project(eye, a).slice(0, 2), project(eye, b).slice(0, 2));
    const side = eyeAt([1.2, 1.66, 3.2], [0, 1.4, 0]), d = project(side, a)[0] - project(side, b)[0]; expect(Math.abs(d)).toBeGreaterThan(0.02);
  });
  it('the notch leaves nothing of beam 3 over the first beam', () => {
    const inside = (p: P3) => { const [u, v] = iso(p), c = iso([1, 0, 0]), k = Math.sqrt(2 / 3) * Math.sqrt(3) / 2; let m = -9; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + Math.PI / 6; m = Math.max(m, (u - c[0]) * Math.cos(a) + (v - c[1]) * Math.sin(a)); } return m < k - 1e-6; };
    for (const f of tribar(n)) if (f.beam === 2) { const c = f.p.reduce((s, p) => [s[0] + p[0] / f.p.length, s[1] + p[1] / f.p.length, s[2] + p[2] / f.p.length] as P3, [0, 0, 0] as P3); expect(inside(c) && f.tag >= 0).toBe(false); }
  });
  it('ramp runs from 0 to 1 and is flat in the corners', () => { expect(tribarRamp([0.3, 0, 0], 0, n)).toBe(0); expect(tribarRamp([n, n, n], 2, n)).toBe(1); expect(tribarRamp([n + 0.2, 0, 0], 0, n)).toBeCloseTo(tribarRamp([n, 0.1, 0], 1, n)); near(tribarPath(3, n).p, [n, n, n]); });
});
describe('endless staircase', () => {
  const e = 0.6, s = stairPlan(4, 3, e);
  it('a lap closes in the drawing only', () => {
    expect(s.steps.length).toBe(s.n); const a = s.steps[0], A = stairView([a.x, 0, a.z], e), B = stairView([a.x + s.dx, s.n * s.rise, a.z + s.dz], e); near(A.slice(0, 2), B.slice(0, 2)); expect(B[2] - A[2]).toBeGreaterThan(1);
    const l = s.steps[s.n - 1]; expect([l.x - 1, l.z]).toEqual([a.x + s.dx, a.z + s.dz]);
    for (let i = 1; i < s.n; i++) expect(Math.abs(s.steps[i].x - s.steps[i - 1].x) + Math.abs(s.steps[i].z - s.steps[i - 1].z)).toBe(1);
  });
});
