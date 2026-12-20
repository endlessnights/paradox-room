/** The six convex regular 4-polytopes with full incidence data, and other figures made of 4D edges. */
import { dist4, dot4, len4, norm4, type V4 } from './math4';

export interface Polytope { name: string; vertices: V4[]; edges: [number, number][]; faces: number[][]; cells: number[][] }
export type PolytopeName = '5' | '8' | '16' | '24' | '120' | '600';
export interface Figure4 { points: V4[]; edges: [number, number][]; /** Points lie on the unit 3-sphere. */ spherical: boolean; showVertices: boolean }

const PHI = (1 + Math.sqrt(5)) / 2, S5 = Math.sqrt(5);
const PERMS: { p: number[]; even: boolean }[] = (() => {
  const out: { p: number[]; even: boolean }[] = [];
  const rec = (p: number[], rest: number[]) => { if (!rest.length) { let inv = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (p[i] > p[j]) inv++; out.push({ p, even: inv % 2 === 0 }); } rest.forEach((r, i) => rec([...p, r], rest.filter((_, k) => k !== i))); };
  rec([], [0, 1, 2, 3]); return out;
})();

/** All sign changes and (even) permutations of a coordinate pattern. */
function orbit(base: V4, mode: 'all' | 'even' | 'odd'): V4[] {
  const seen = new Set<string>(), out: V4[] = [];
  for (const { p, even } of PERMS) {
    if (mode !== 'all' && (mode === 'even') !== even) continue;
    for (let s = 0; s < 16; s++) {
      const v = p.map((k) => base[k] * ((s >> k) & 1 ? -1 : 1) + 0) as V4, key = v.map((x) => Math.round(x * 1e6) + 0).join();
      if (!seen.has(key)) { seen.add(key); out.push(v); }
    }
  }
  return out;
}
const unit = (a: V4[]): V4[] => a.map(norm4);
const verts24 = (): V4[] => [...orbit([0.5, 0.5, 0.5, 0.5], 'all'), ...orbit([1, 0, 0, 0], 'all')];
const verts600 = (mode: 'even' | 'odd'): V4[] => [...verts24(), ...orbit([PHI / 2, 0.5, 1 / (2 * PHI), 0], mode)];
const verts120 = (): V4[] => unit([
  ...orbit([0, 0, 2, 2], 'all'), ...orbit([1, 1, 1, S5], 'all'), ...orbit([PHI ** -2, PHI, PHI, PHI], 'all'), ...orbit([1 / PHI, 1 / PHI, 1 / PHI, PHI ** 2], 'all'),
  ...orbit([0, PHI ** -2, 1, PHI ** 2], 'even'), ...orbit([0, 1 / PHI, PHI, S5], 'even'), ...orbit([1 / PHI, 1, PHI, 2], 'even'),
]);
const verts5 = (): V4[] => unit([[1, 1, 1, -1 / S5], [1, -1, -1, -1 / S5], [-1, 1, -1, -1 / S5], [-1, -1, 1, -1 / S5], [0, 0, 0, 4 / S5]]);

function edgesOf(v: V4[]): [number, number][] {
  let min = Infinity; for (let j = 1; j < v.length; j++) min = Math.min(min, dist4(v[0], v[j]));
  const out: [number, number][] = [];
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) if (dist4(v[i], v[j]) < min * 1.001) out.push([i, j]);
  return out;
}
/** Vertices of the cell facing direction n: those with the greatest dot product. */
const cellsOf = (v: V4[], normals: V4[]): number[][] => normals.map((n) => { let m = -2; const d = v.map((p) => { const x = dot4(p, n); if (x > m) m = x; return x; }); return d.flatMap((x, i) => (x > m - 1e-6 ? [i] : [])); });

const SPEC: Record<PolytopeName, { v: () => V4[]; n: (() => V4[])[]; cell: number; face: number }> = {
  '5': { v: verts5, n: [() => verts5().map((p) => p.map((x) => -x) as V4)], cell: 4, face: 3 },
  '8': { v: () => orbit([0.5, 0.5, 0.5, 0.5], 'all'), n: [() => orbit([1, 0, 0, 0], 'all')], cell: 8, face: 4 },
  '16': { v: () => orbit([1, 0, 0, 0], 'all'), n: [() => orbit([0.5, 0.5, 0.5, 0.5], 'all')], cell: 4, face: 3 },
  '24': { v: verts24, n: [() => unit(orbit([1, 1, 0, 0], 'all'))], cell: 6, face: 3 },
  '120': { v: verts120, n: [() => verts600('even'), () => verts600('odd')], cell: 20, face: 5 },
  '600': { v: () => verts600('even'), n: [verts120, () => verts120().map(([a, b, c, d]) => [b, a, c, d] as V4)], cell: 4, face: 3 },
};
const cache = new Map<string, Polytope>();

export function polytope(name: PolytopeName): Polytope {
  const hit = cache.get(name); if (hit) return hit;
  const s = SPEC[name], vertices = s.v(), edges = edgesOf(vertices);
  const cells = s.n.map((n) => cellsOf(vertices, n())).find((c) => c.every((x) => x.length === s.cell)) ?? [];
  // Two cells that share a whole polygon share a face.
  const adj = vertices.map(() => new Set<number>()); for (const [a, b] of edges) { adj[a].add(b); adj[b].add(a); }
  const byVertex = vertices.map(() => [] as number[]); cells.forEach((c, i) => c.forEach((v) => byVertex[v].push(i)));
  const faces: number[][] = [], sets = cells.map((c) => new Set(c));
  cells.forEach((c, i) => {
    const near = new Set<number>(); for (const v of c) for (const j of byVertex[v]) if (j > i) near.add(j);
    for (const j of near) { const f = c.filter((v) => sets[j].has(v)); if (f.length === s.face) faces.push(cycle(f, adj)); }
  });
  const p = { name, vertices, edges, faces, cells }; cache.set(name, p); return p;
}
/** Orders the vertices of a polygon along its edges. */
function cycle(f: number[], adj: Set<number>[]): number[] {
  const out = [f[0]], left = new Set(f.slice(1));
  while (left.size) { const n = [...left].find((v) => adj[out[out.length - 1]].has(v)); if (n === undefined) break; out.push(n); left.delete(n); }
  return out;
}

export const polytopeFigure = (name: PolytopeName): Figure4 => { const p = polytope(name); return { points: p.vertices, edges: p.edges, spherical: true, showVertices: true }; };

/** Hopf fibration: great circles of the 3-sphere, one for each point of an ordinary sphere. */
export function hopfFigure(rings = [0.16, 0.36, 0.56, 0.78], perRing = [6, 14, 18, 14], arcs = 10): Figure4 {
  const points: V4[] = [], edges: [number, number][] = [];
  const fibre = (theta: number, phi: number) => {
    const b = points.length, c = Math.cos(theta / 2), s = Math.sin(theta / 2);
    for (let i = 0; i < arcs; i++) { const t = (i / arcs) * Math.PI * 2; points.push([c * Math.cos(t + phi), c * Math.sin(t + phi), s * Math.cos(t), s * Math.sin(t)]); edges.push([b + i, b + ((i + 1) % arcs)]); }
  };
  rings.forEach((r, k) => { for (let i = 0; i < perRing[k]; i++) fibre(r * Math.PI, (i / perRing[k]) * Math.PI * 2 + k * 0.4); });
  fibre(0, 0); fibre(Math.PI, 0);
  return { points, edges, spherical: true, showVertices: false };
}
/** Closed or twisted grid of a surface in 4D. `fu`/`fv` describe how the ends are glued. */
export function gridFigure(nu: number, nv: number, fn: (u: number, v: number) => V4, glue: 'torus' | 'klein', spherical: boolean, stepU = 1, stepV = 1): Figure4 {
  const points: V4[] = [], edges: [number, number][] = [], id = (i: number, j: number) => { let a = i, b = ((j % nv) + nv) % nv; if (a >= nu) { a -= nu; if (glue === 'klein') b = (nv - b) % nv; } return a * nv + b; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) points.push(fn((i / nu) * Math.PI * 2, (j / nv) * Math.PI * 2));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { if (j % stepV === 0) edges.push([id(i, j), id(i + 1, j)]); if (i % stepU === 0) edges.push([id(i, j), id(i, j + 1)]); }
  return { points, edges, spherical, showVertices: false };
}
/** Clifford torus: the flat torus inside the 3-sphere. */
export const cliffordFigure = (n = 24): Figure4 => gridFigure(n, n, (u, v) => [Math.cos(u) * Math.SQRT1_2, Math.sin(u) * Math.SQRT1_2, Math.cos(v) * Math.SQRT1_2, Math.sin(v) * Math.SQRT1_2], 'torus', true);
/** Klein bottle embedded in 4D without self-intersection. */
export const klein4 = (u: number, v: number, R = 0.62, r = 0.34): V4 => { const c = Math.cos(v), s = Math.sin(v); return [(R + r * c) * Math.cos(u), (R + r * c) * Math.sin(u), r * s * Math.cos(u / 2), r * s * Math.sin(u / 2)]; };
export const kleinFigure = (): Figure4 => gridFigure(36, 16, (u, v) => klein4(u, v), 'klein', false);

export interface EdgePair { a0: V4; a1: V4; b0: V4; b1: V4 }
/**
 * Pairs the edges of two figures so one can turn into the other. The smaller set
 * is covered completely; surplus edges split off from, or merge into, their nearest partner.
 */
export function matchEdges(A: Figure4, B: Figure4): EdgePair[] {
  const flip = A.edges.length < B.edges.length, big = flip ? B : A, small = flip ? A : B;
  const seg = (f: Figure4) => f.edges.map(([i, j]) => { const a = f.points[i], b = f.points[j]; return { a, b, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, (a[3] + b[3]) / 2] as V4 }; });
  const X = seg(big), Y = seg(small), to = new Int32Array(X.length).fill(-1);
  Y.forEach((y, k) => { let best = -1, bd = Infinity; X.forEach((x, i) => { if (to[i] >= 0) return; const d = dist4(x.m, y.m); if (d < bd) { bd = d; best = i; } }); if (best >= 0) to[best] = k; });
  return X.map((x, i) => {
    let k = to[i]; if (k < 0) { let bd = Infinity; Y.forEach((y, n) => { const d = dist4(x.m, y.m); if (d < bd) { bd = d; k = n; } }); }
    const y = Y[k], same = dist4(x.a, y.a) + dist4(x.b, y.b) <= dist4(x.a, y.b) + dist4(x.b, y.a), p = same ? y.a : y.b, q = same ? y.b : y.a;
    return flip ? { a0: p, a1: q, b0: x.a, b1: x.b } : { a0: x.a, a1: x.b, b0: p, b1: q };
  });
}

/** Edge list of every cell, for slicing. */
export function cellEdges(p: Polytope): [number, number][][] {
  const own = p.vertices.map(() => new Set<number>()); p.cells.forEach((c, i) => c.forEach((v) => own[v].add(i)));
  const out: [number, number][][] = p.cells.map(() => []);
  for (const e of p.edges) for (const c of own[e[0]]) if (own[e[1]].has(c)) out[c].push(e);
  return out;
}
export interface SliceFace { cell: number; points: [number, number, number][] }
/** Cuts the solid polytope with the hyperplane w = c. `v` are already rotated vertices. The faces bound a convex polyhedron. */
export function slice(v: ArrayLike<number>[], cells: [number, number][][], c: number): SliceFace[] {
  const out: SliceFace[] = [], d = v.map((p) => p[3] - c + 1e-9);
  cells.forEach((edges, k) => {
    const pts: [number, number, number][] = [];
    for (const [i, j] of edges) if (d[i] > 0 !== d[j] > 0) { const t = d[i] / (d[i] - d[j]), a = v[i], b = v[j], q: [number, number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; if (!pts.some((r) => Math.abs(r[0] - q[0]) + Math.abs(r[1] - q[1]) + Math.abs(r[2] - q[2]) < 1e-6)) pts.push(q); }
    if (pts.length < 3) return;
    out.push({ cell: k, points: orderConvex(pts) });
  });
  return out;
}
/** Sorts the corners of a planar convex polygon; the normal points away from the origin. */
export function orderConvex(p: [number, number, number][]): [number, number, number][] {
  const n = p.length, c = [0, 0, 0]; for (const q of p) for (let i = 0; i < 3; i++) c[i] += q[i] / n;
  let far = 0, fd = -1; p.forEach((q, i) => { const d = Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]); if (d > fd) { fd = d; far = i; } });
  if (fd < 1e-9) return p;
  const u = p[far].map((x, i) => (x - c[i]) / fd);
  let w: number[] = [0, 0, 0], wl = 0;
  for (const q of p) { const r = q.map((x, i) => x - c[i]), k = r[0] * u[0] + r[1] * u[1] + r[2] * u[2], s = r.map((x, i) => x - k * u[i]), l = Math.hypot(s[0], s[1], s[2]); if (l > wl) { wl = l; w = s.map((x) => x / l); } }
  const nrm = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], out = nrm[0] * c[0] + nrm[1] * c[1] + nrm[2] * c[2] >= 0 ? 1 : -1;
  const ang = (q: number[]) => Math.atan2(out * ((q[0] - c[0]) * w[0] + (q[1] - c[1]) * w[1] + (q[2] - c[2]) * w[2]), (q[0] - c[0]) * u[0] + (q[1] - c[1]) * u[1] + (q[2] - c[2]) * u[2]);
  return [...p].sort((a, b) => ang(a) - ang(b));
}
export const radius4 = (f: Figure4): number => Math.max(...f.points.map(len4));
