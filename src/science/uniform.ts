/**
 * Uniform polyhedra by Wythoff's construction: a point inside a triangle of three mirrors is reflected
 * until it has an image in each of the 24, 48 or 120 chambers; the images are the vertices. Pure maths.
 */
export type P3 = [number, number, number];
export type M3 = number[]; // row major
export type Family = 'T' | 'O' | 'I';
/** Weights of the generating point with respect to the corners of the mirror triangle. */
export type Weights = [number, number, number];
export interface Face { idx: number[]; /** 0 = around the p-fold axis, 1 = around the two-fold axis, 2 = around the three-fold axis, 3 = snub triangle. */ kind: number }
interface Group { p: number; w: P3[]; els: M3[]; faces: Face[]; rot: number[]; snub: Face[]; gen: M3[] }

export const dot3 = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: ArrayLike<number>, b: ArrayLike<number>): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mulM = (a: M3, b: M3): M3 => { const o: M3 = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]); return o; };
export const apply3 = (m: M3, v: ArrayLike<number>): P3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const detM = (m: M3) => dot3(m, cross3([m[3], m[4], m[5]], [m[6], m[7], m[8]]));
const keyM = (m: M3) => m.map((x) => Math.round(x * 1e4) + 0).join();
const I3: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const cache = new Map<Family, Group>();
export function group(f: Family): Group {
  const hit = cache.get(f); if (hit) return hit;
  const p = f === 'T' ? 3 : f === 'O' ? 4 : 5, cp = Math.cos(Math.PI / p), cq = 0.5;
  // mirrors with angles π/p, π/3 and π/2; the p-fold axis points up (+y)
  const n0: P3 = [1, 0, 0], n1: P3 = [-cp, 0, Math.sin(Math.PI / p)], z = -cq / n1[2], n2: P3 = [0, Math.sqrt(1 - z * z), z], n = [n0, n1, n2];
  const d = dot3(n0, cross3(n1, n2)), w = [cross3(n1, n2), cross3(n2, n0), cross3(n0, n1)].map((v) => v.map((x) => x / d) as P3);
  const gen = n.map((v) => { const m = [...I3]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 3 + j] -= 2 * v[i] * v[j]; return m; });
  const els: M3[] = [I3], at = new Map([[keyM(I3), 0]]); for (let i = 0; i < els.length; i++) for (const g of gen) { const m = mulM(els[i], g), k = keyM(m); if (!at.has(k)) { at.set(k, els.length); els.push(m); } }
  const id = (m: M3) => at.get(keyM(m))!, faces: Face[] = [];
  // the polygon around an axis is the orbit of the point under the two mirrors that meet there
  for (const [a, b, order, kind] of [[0, 1, p, 0], [0, 2, 2, 1], [1, 2, 3, 2]]) {
    const done = new Set<number>(); for (let i = 0; i < els.length; i++) { if (done.has(i)) continue; let m = els[i]; const idx: number[] = []; for (let k = 0; k < order * 2; k++) { const j = id(m); idx.push(j); done.add(j); m = mulM(m, gen[k % 2 ? b : a]); } faces.push({ idx, kind }); }
  }
  const rot = els.flatMap((m, i) => (detM(m) > 0 ? [i] : [])), A = mulM(gen[0], gen[1]), B = mulM(gen[1], gen[2]), C = mulM(gen[0], gen[2]), snub: Face[] = [];
  for (const [g, order, kind] of [[A, p, 0], [B, 3, 2]] as [M3, number, number][]) { const done = new Set<number>(); for (const i of rot) { if (done.has(i)) continue; let m = els[i]; const idx: number[] = []; for (let k = 0; k < order; k++) { const j = id(m); idx.push(j); done.add(j); m = mulM(m, g); } snub.push({ idx, kind }); } }
  for (const i of rot) snub.push({ idx: [i, id(mulM(els[i], A)), id(mulM(els[i], C))], kind: 3 });
  const out = { p, w, els, faces, rot, snub, gen }; cache.set(f, out); return out;
}
/** The generating point on the unit sphere. */
export function seed(f: Family, w: Weights): P3 { const g = group(f), v: P3 = [0, 0, 0]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) v[j] += w[i] * g.w[i][j]; const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
/** Images of the point, three numbers per group element. */
export function orbitOf(f: Family, w: Weights, out = new Float64Array(group(f).els.length * 3)): Float64Array { const g = group(f), s = seed(f, w); g.els.forEach((m, i) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = m[k * 3] * s[0] + m[k * 3 + 1] * s[1] + m[k * 3 + 2] * s[2]; }); return out; }

const snubs = new Map<Family, Weights>();
/** Weights that make all edges of the snub form equal. */
export function snubWeights(f: Family): Weights {
  const hit = snubs.get(f); if (hit) return hit;
  const g = group(f), A = mulM(g.gen[0], g.gen[1]), B = mulM(g.gen[1], g.gen[2]), C = mulM(g.gen[0], g.gen[2]);
  const err = (w: Weights): [number, number] => { const s = seed(f, w), l = [A, B, C].map((m) => { const q = apply3(m, s); return Math.hypot(q[0] - s[0], q[1] - s[1], q[2] - s[2]); }); return [l[0] - l[1], l[1] - l[2]]; };
  let a = 0.36, b = 0.28; for (let i = 0; i < 80; i++) { const e = err([a, b, 1 - a - b]), h = 1e-6, x = err([a + h, b, 1 - a - h - b]), y = err([a, b + h, 1 - a - b - h]), j = [(x[0] - e[0]) / h, (y[0] - e[0]) / h, (x[1] - e[1]) / h, (y[1] - e[1]) / h], d = j[0] * j[3] - j[1] * j[2]; a -= (0.7 * (e[0] * j[3] - e[1] * j[1])) / d; b -= (0.7 * (j[0] * e[1] - j[2] * e[0])) / d; }
  const w: Weights = [a, b, 1 - a - b]; snubs.set(f, w); return w;
}

export interface Solid { verts: P3[]; faces: Face[]; edges: [number, number][]; /** Faces on both sides of every edge. */ sides: [number, number][] }
const normalOf = (a: P3, b: P3, c: P3): P3 => cross3([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
/** Merges coinciding images: the polyhedron that is really there. */
export function solid(f: Family, w: Weights, chiral = false, eps = 1e-4): Solid {
  const g = group(f), P = orbitOf(f, w), verts: P3[] = [], to = new Int32Array(g.els.length).fill(-1);
  for (const i of chiral ? g.rot : g.els.keys()) { let k = verts.findIndex((v) => Math.abs(v[0] - P[i * 3]) < eps && Math.abs(v[1] - P[i * 3 + 1]) < eps && Math.abs(v[2] - P[i * 3 + 2]) < eps); if (k < 0) { k = verts.length; verts.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); } to[i] = k; }
  const faces: Face[] = [], edges: [number, number][] = [], sides: [number, number][] = [], at = new Map<number, number>();
  for (const q of chiral ? g.snub : g.faces) { const idx: number[] = []; for (const i of q.idx) if (!idx.includes(to[i])) idx.push(to[i]); if (idx.length > 2) { const n = normalOf(verts[idx[0]], verts[idx[1]], verts[idx[2]]); if (dot3(n, verts[idx[0]]) < 0) idx.reverse(); faces.push({ idx, kind: q.kind }); } }
  faces.forEach((q, n) => q.idx.forEach((a, i) => { const b = q.idx[(i + 1) % q.idx.length], k = Math.min(a, b) * 1000 + Math.max(a, b), e = at.get(k); if (e === undefined) { at.set(k, edges.length); edges.push([Math.min(a, b), Math.max(a, b)]); sides.push([n, n]); } else sides[e][1] = n; }));
  return { verts, faces, edges, sides };
}
/** Polar reciprocal with respect to a sphere of radius r: one vertex per face, one edge per edge. */
export function dual(s: Solid, r = 1): { verts: P3[]; edges: [number, number][] } {
  return { verts: s.faces.map((f) => { const a = s.verts[f.idx[0]], n = normalOf(a, s.verts[f.idx[1]], s.verts[f.idx[2]]), k = (r * r) / dot3(n, a); return [n[0] * k, n[1] * k, n[2] * k]; }), edges: s.sides };
}
export const midradius = (s: Solid): number => { const [a, b] = s.edges[0].map((i) => s.verts[i]); return Math.hypot(a[0] + b[0], a[1] + b[1], a[2] + b[2]) / 2; };

export type Form = 'regular' | 'truncated' | 'rectified' | 'bitruncated' | 'dual' | 'expanded' | 'bevelled' | 'snub';
export const FORMS: Record<Exclude<Form, 'snub'>, Weights> = { regular: [1, 0, 0], truncated: [0.5, 0.5, 0], rectified: [0, 1, 0], bitruncated: [0, 0.5, 0.5], dual: [0, 0, 1], expanded: [0.5, 0, 0.5], bevelled: [1 / 3, 1 / 3, 1 / 3] };
export const weightsOf = (f: Family, form: Form): Weights => (form === 'snub' ? snubWeights(f) : FORMS[form]);
export interface Entry { family: Family; form: Form; ru: string; en: string }
/** Five Platonic and thirteen Archimedean solids. */
export const PLATO: Entry[] = [
  { family: 'T', form: 'regular', ru: 'Тетраэдр', en: 'Tetrahedron' }, { family: 'O', form: 'regular', ru: 'Куб', en: 'Cube' }, { family: 'O', form: 'dual', ru: 'Октаэдр', en: 'Octahedron' }, { family: 'I', form: 'regular', ru: 'Додекаэдр', en: 'Dodecahedron' }, { family: 'I', form: 'dual', ru: 'Икосаэдр', en: 'Icosahedron' },
];
export const ARCHIMEDES: Entry[] = [
  { family: 'T', form: 'truncated', ru: 'Усечённый тетраэдр', en: 'Truncated tetrahedron' },
  { family: 'O', form: 'rectified', ru: 'Кубооктаэдр', en: 'Cuboctahedron' }, { family: 'O', form: 'truncated', ru: 'Усечённый куб', en: 'Truncated cube' }, { family: 'O', form: 'bitruncated', ru: 'Усечённый октаэдр', en: 'Truncated octahedron' }, { family: 'O', form: 'expanded', ru: 'Ромбокубооктаэдр', en: 'Rhombicuboctahedron' }, { family: 'O', form: 'bevelled', ru: 'Усечённый кубооктаэдр', en: 'Truncated cuboctahedron' }, { family: 'O', form: 'snub', ru: 'Курносый куб', en: 'Snub cube' },
  { family: 'I', form: 'rectified', ru: 'Икосододекаэдр', en: 'Icosidodecahedron' }, { family: 'I', form: 'truncated', ru: 'Усечённый додекаэдр', en: 'Truncated dodecahedron' }, { family: 'I', form: 'bitruncated', ru: 'Усечённый икосаэдр', en: 'Truncated icosahedron' }, { family: 'I', form: 'expanded', ru: 'Ромбоикосододекаэдр', en: 'Rhombicosidodecahedron' }, { family: 'I', form: 'bevelled', ru: 'Усечённый икосододекаэдр', en: 'Truncated icosidodecahedron' }, { family: 'I', form: 'snub', ru: 'Курносый додекаэдр', en: 'Snub dodecahedron' },
];
/** Name of the body in the chamber, e.g. the expanded tetrahedron is the cuboctahedron. */
export function nameOf(f: Family, form: Form): { ru: string; en: string } {
  if (f === 'T') { const alias: Record<Form, [Family, Form]> = { regular: ['T', 'regular'], dual: ['T', 'regular'], truncated: ['T', 'truncated'], bitruncated: ['T', 'truncated'], rectified: ['O', 'dual'], expanded: ['O', 'rectified'], bevelled: ['O', 'bitruncated'], snub: ['I', 'dual'] }; [f, form] = alias[form]; }
  return [...PLATO, ...ARCHIMEDES].find((e) => e.family === f && e.form === form)!;
}
