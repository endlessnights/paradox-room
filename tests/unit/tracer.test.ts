import { describe, expect, it } from 'vitest';
import { buildBvh, trace } from '../../src/tracer/bvh';
import { packNormal, unpackNormal } from '../../src/tracer/gather';

const rnd = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const soup = (n: number, seed = 5) => { const r = rnd(seed), p = new Float32Array(n * 9); for (let i = 0; i < n; i++) { const c = [r() * 10, r() * 4, r() * 10]; for (let j = 0; j < 9; j++) p[i * 9 + j] = c[j % 3] + (r() - 0.5) * 0.6; } return p; };

describe('path tracer geometry', () => {
  it('keeps every triangle exactly once and bounds it', () => {
    const p = soup(3000), b = buildBvh(p), F = new Float32Array(b.nodes), U = new Uint32Array(b.nodes), seen = new Uint8Array(3000);
    for (let i = 0; i < b.count; i++) { const n = U[i * 8 + 7]; if (n) for (let k = U[i * 8 + 3]; k < U[i * 8 + 3] + n; k++) { const t = b.order[k]; seen[t]++; for (let j = 0; j < 9; j++) { expect(p[t * 9 + j]).toBeGreaterThanOrEqual(F[i * 8 + (j % 3)]); expect(p[t * 9 + j]).toBeLessThanOrEqual(F[i * 8 + 4 + (j % 3)]); } } }
    expect(seen.every((x) => x === 1)).toBe(true); expect(b.depth).toBeLessThan(40);
  });
  it('finds the same nearest hit as a search through all triangles', () => {
    const p = soup(1200, 9), b = buildBvh(p), r = rnd(77); let hits = 0;
    const flat = { nodes: new ArrayBuffer(32), order: Uint32Array.from({ length: 1200 }, (_, i) => i), count: 1, depth: 1 }; new Float32Array(flat.nodes).set([-9, -9, -9, 0, 20, 20, 20, 0]); new Uint32Array(flat.nodes)[3] = 0; new Uint32Array(flat.nodes)[7] = 1200;
    for (let i = 0; i < 150; i++) { const o = [r() * 10, r() * 4, r() * 10], a = r() * 7, y = r() * 2 - 1, d = [Math.cos(a), y, Math.sin(a)], l = Math.hypot(...d), n = d.map((x) => x / l), A = trace(p, b, o, n), B = trace(p, flat, o, n); expect(A.tri).toBe(B.tri); expect(A.t).toBeCloseTo(B.t, 5); if (A.tri >= 0) hits++; }
    expect(hits).toBeGreaterThan(20);
  });
  it('survives coincident triangles', () => { const one = soup(1), p = new Float32Array(900); for (let i = 0; i < 100; i++) p.set(one, i * 9); const b = buildBvh(p); expect([...b.order].sort((x, y) => x - y)).toEqual(Array.from({ length: 100 }, (_, i) => i)); });
  it('packs normals to within a fraction of a degree', () => { const r = rnd(3); for (let i = 0; i < 300; i++) { const v = [r() - 0.5, r() - 0.5, r() - 0.5], l = Math.hypot(...v), n = v.map((x) => x / l), q = unpackNormal(packNormal(n[0], n[1], n[2])); expect(q[0] * n[0] + q[1] * n[1] + q[2] * n[2]).toBeGreaterThan(0.999999); } });
});
