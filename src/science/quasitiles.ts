/**
 * Aperiodic tilings. Penrose rhombs are made by de Bruijn's method: they are a slice of the five-dimensional
 * cubic lattice. Kites and darts are made by repeated subdivision, the spectre by its nine marked clusters. Pure maths.
 */
export type P2 = [number, number];
const { cos, sin, PI, ceil, sqrt } = Math;
export const PHI = (1 + sqrt(5)) / 2;
const C5 = Array.from({ length: 5 }, (_, j) => cos((2 * PI * j) / 5)), S5 = Array.from({ length: 5 }, (_, j) => sin((2 * PI * j) / 5));

export interface Rhomb { /** 1 = thick (72°), 0 = thin (36°). */ fat: 0 | 1; /** Corners in order; the first one carries index 1 or 4, the third one 3 or 2. */ p: [P2, P2, P2, P2]; /** Indices of the corners, 1..4. */ k: [number, number, number, number]; /** Lattice point of the first corner. */ n: number[] }
/** Grid offsets: they add up to zero, `shift` slides the window in the perpendicular plane. */
export const offsets = (shift: P2, base = [0.137, 0.271, -0.193, 0.059]): number[] => { const g = [...base, -base.reduce((a, b) => a + b, 0)]; return g.map((x, j) => x + shift[0] * C5[(2 * j) % 5] + shift[1] * S5[(2 * j) % 5]); };
export const place5 = (n: ArrayLike<number>): P2 => { let x = 0, y = 0; for (let j = 0; j < 5; j++) { x += n[j] * C5[j]; y += n[j] * S5[j]; } return [x, y]; };
/** The same lattice point seen in the perpendicular plane. */
export const perp5 = (n: ArrayLike<number>): P2 => { let x = 0, y = 0; for (let j = 0; j < 5; j++) { x += n[j] * C5[(2 * j) % 5]; y += n[j] * S5[(2 * j) % 5]; } return [x, y]; };
/** All rhombs (edge 1) that touch a disc of radius R about c. */
export function rhombs(g: number[], c: P2, R: number): Rhomb[] {
  const out: Rhomb[] = []; let ox = 0, oy = 0; for (let j = 0; j < 5; j++) { ox += g[j] * C5[j]; oy += g[j] * S5[j]; }
  const zx = (c[0] - ox) / 2.5, zy = (c[1] - oy) / 2.5, r = (R + 3) / 2.5;
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) {
    const det = C5[a] * S5[b] - C5[b] * S5[a], ma = zx * C5[a] + zy * S5[a] + g[a], mb = zx * C5[b] + zy * S5[b] + g[b], fat = b - a === 1 || b - a === 4 ? 1 : 0;
    for (let i = ceil(ma - r); i <= ma + r; i++) for (let j = ceil(mb - r); j <= mb + r; j++) {
      const u = i - g[a], v = j - g[b], x = (u * S5[b] - v * S5[a]) / det, y = (v * C5[a] - u * C5[b]) / det; if ((x - zx) ** 2 + (y - zy) ** 2 > r * r) continue;
      const n = [0, 0, 0, 0, 0]; let s = 0; for (let q = 0; q < 5; q++) { n[q] = q === a ? i : q === b ? j : ceil(x * C5[q] + y * S5[q] + g[q]); s += n[q]; }
      const [px, py] = place5(n), A: P2 = [px, py], B: P2 = [px + C5[a], py + S5[a]], D: P2 = [px + C5[b], py + S5[b]], E: P2 = [B[0] + C5[b], B[1] + S5[b]]; if ((px + E[0] - 2 * c[0]) ** 2 + (py + E[1] - 2 * c[1]) ** 2 > 4 * (R + 1) ** 2) continue;
      // corners have indices s, s+1, s+2, s+1 with s = 1 or 2
      if (s === 1) out.push({ fat, p: [A, B, E, D], k: [1, 2, 3, 2], n }); else { const m = [...n]; m[a]++; m[b]++; out.push({ fat, p: [E, D, A, B], k: [s + 2, s + 1, s, s + 1], n: m }); }
    }
  }
  return out;
}

/** Half tiles: kind 0 = half kite, 1 = half dart; A, B, C in Robinson's order. */
export interface Half { kind: 0 | 1; a: P2; b: P2; c: P2 }
const along = (a: P2, b: P2): P2 => [a[0] + (b[0] - a[0]) / PHI, a[1] + (b[1] - a[1]) / PHI];
/** One step of the subdivision of kites and darts. */
export function split(t: Half): Half[] {
  const { a, b, c } = t;
  if (!t.kind) { const q = along(a, b), r = along(b, c); return [{ kind: 1, a: r, b: q, c: b }, { kind: 0, a: q, b: a, c: r }, { kind: 0, a: c, b: a, c: r }]; }
  const p = along(c, a); return [{ kind: 1, a: b, b: p, c: a }, { kind: 0, a: p, b: c, c: b }];
}
/** The sun: five kites around a point, long edge = size. */
export const sun = (size: number): Half[] => Array.from({ length: 10 }, (_, i) => { const r = (k: number): P2 => [size * cos(((2 * i + k) * PI) / 10), size * sin(((2 * i + k) * PI) / 10)], o: P2 = [0, 0]; return i % 2 ? { kind: 0, a: r(-1), b: o, c: r(1) } : { kind: 0, a: r(1), b: o, c: r(-1) }; });
/** Half kites and darts with long edge φ^k in a disc, and their ancestors `up` generations earlier. The pattern does not depend on the disc, and scaling everything by φ^STEP gives the same pattern with k + STEP. */
export function kites(k: number, c: P2, R: number, up = 0): { tiles: Half[]; parents: Half[] } {
  const need = Math.hypot(...c) + R; let e = Math.ceil((k + up) / STEP) * STEP; while (PHI ** e * 0.8 < need) e += STEP;
  const m = e - k; let l = PHI ** e, cur = sun(l), parents = cur; const near = (t: Half, s: number) => { const x = (t.a[0] + t.b[0] + t.c[0]) / 3 - c[0], y = (t.a[1] + t.b[1] + t.c[1]) / 3 - c[1], r = R + s; return x * x + y * y < r * r; };
  for (let i = 0; i < m; i++) { if (i === m - up) parents = cur; l /= PHI; const next: Half[] = []; for (const t of cur) for (const s of split(t)) if (near(s, l)) next.push(s); cur = next; }
  return { tiles: cur, parents: up ? parents : [] };
}
/** After this many subdivisions the middle of the sun looks the same again. */
export const STEP = 4;

/** Affine map: x' = a x + b y + c, y' = d x + e y + f. */
export type T2 = [number, number, number, number, number, number];
const mulT = (p: T2, q: T2): T2 => [p[0] * q[0] + p[1] * q[3], p[0] * q[1] + p[1] * q[4], p[0] * q[2] + p[1] * q[5] + p[2], p[3] * q[0] + p[4] * q[3], p[3] * q[1] + p[4] * q[4], p[3] * q[2] + p[4] * q[5] + p[5]];
export const applyT = (t: T2, p: P2): P2 => [t[0] * p[0] + t[1] * p[1] + t[2], t[3] * p[0] + t[4] * p[1] + t[5]];
const rotT = (a: number): T2 => [cos(a), -sin(a), 0, sin(a), cos(a), 0], H3 = sqrt(3) / 2, ID: T2 = [1, 0, 0, 0, 1, 0];
/** Fourteen corners of the tile by Smith, Myers, Kaplan and Goodman-Strauss (2023), all edges of length 1. */
export const SPECTRE: P2[] = [[0, 0], [1, 0], [1.5, -H3], [1.5 + H3, 0.5 - H3], [1.5 + H3, 1.5 - H3], [2.5 + H3, 1.5 - H3], [3 + H3, 1.5], [3, 2], [3 - H3, 1.5], [2.5 - H3, 1.5 + H3], [1.5 - H3, 1.5 + H3], [0.5 - H3, 1.5 + H3], [-H3, 1.5], [0, 1]];
type Label = 'Gamma' | 'Delta' | 'Theta' | 'Lambda' | 'Xi' | 'Pi' | 'Sigma' | 'Phi' | 'Psi';
const RULES: Record<Label, (Label | null)[]> = {
  Gamma: ['Pi', 'Delta', null, 'Theta', 'Sigma', 'Xi', 'Phi', 'Gamma'], Delta: ['Xi', 'Delta', 'Xi', 'Phi', 'Sigma', 'Pi', 'Phi', 'Gamma'], Theta: ['Psi', 'Delta', 'Pi', 'Phi', 'Sigma', 'Pi', 'Phi', 'Gamma'],
  Lambda: ['Psi', 'Delta', 'Xi', 'Phi', 'Sigma', 'Pi', 'Phi', 'Gamma'], Xi: ['Psi', 'Delta', 'Pi', 'Phi', 'Sigma', 'Psi', 'Phi', 'Gamma'], Pi: ['Psi', 'Delta', 'Xi', 'Phi', 'Sigma', 'Psi', 'Phi', 'Gamma'],
  Sigma: ['Xi', 'Delta', 'Xi', 'Phi', 'Sigma', 'Pi', 'Lambda', 'Gamma'], Phi: ['Psi', 'Delta', 'Psi', 'Phi', 'Sigma', 'Pi', 'Phi', 'Gamma'], Psi: ['Psi', 'Delta', 'Psi', 'Phi', 'Sigma', 'Psi', 'Phi', 'Gamma'],
};
interface Level { quad: P2[]; ts: T2[]; /** Radius about the origin that contains the whole cluster. */ r: number }
const levels: Level[] = [];
/** Placement of the eight children inside a cluster of level n. */
function level(n: number): Level {
  for (let i = levels.length; i <= n; i++) {
    if (!i) { levels.push({ quad: [SPECTRE[3], SPECTRE[5], SPECTRE[7], SPECTRE[11]], ts: [], r: 7 }); continue; }
    const { quad, r } = levels[i - 1], ts: T2[] = [ID]; let ang = 0, rot: T2 = ID, q = quad;
    for (const [a, from, to] of [[60, 3, 1], [0, 2, 0], [60, 3, 1], [60, 3, 1], [0, 2, 0], [60, 3, 1], [-120, 3, 3]]) { ang += a; if (a) { rot = rotT((ang * PI) / 180); q = quad.map((p) => applyT(rot, p)); } const goal = applyT(ts[ts.length - 1], quad[from]); ts.push(mulT([1, 0, goal[0] - q[to][0], 0, 1, goal[1] - q[to][1]], rot)); }
    for (let k = 0; k < 8; k++) ts[k] = mulT([-1, 0, 0, 0, 1, 0], ts[k]);
    levels.push({ ts, quad: [applyT(ts[6], quad[2]), applyT(ts[5], quad[1]), applyT(ts[3], quad[2]), applyT(ts[0], quad[1])], r: Math.max(...ts.map((t) => Math.hypot(t[2], t[5]))) + r });
  }
  return levels[n];
}
/** Second tile of the pair called Mystic, turned by 30 degrees. */
const TWIN: T2 = mulT([1, 0, SPECTRE[8][0], 0, 1, SPECTRE[8][1]], rotT(PI / 6));
export interface Tile { t: T2; odd: boolean }
/** Spectres inside a disc; the cluster of level n contains about 8^n of them. */
export function spectres(n: number, c: P2, R: number): Tile[] {
  const out: Tile[] = [], near = (t: T2, r: number) => (t[2] - c[0]) ** 2 + (t[5] - c[1]) ** 2 < (R + r) ** 2;
  const rec = (lab: Label, k: number, t: T2) => {
    if (!near(t, level(k).r)) return;
    if (!k) { if (near(t, 4)) out.push({ t, odd: false }); if (lab === 'Gamma') { const u = mulT(t, TWIN); if (near(u, 4)) out.push({ t: u, odd: true }); } return; }
    const L = level(k); RULES[lab].forEach((l, i) => { if (l) rec(l, k - 1, mulT(t, L.ts[i])); });
  };
  rec('Delta', n, ID); return out;
}
/** Centre of the cluster of level n (n up to 4). */
export function heart(n: number): P2 { const all = spectres(n, [0, 0], 1e6); let x = 0, y = 0; for (const q of all) { x += q.t[2]; y += q.t[5]; } return [x / all.length, y / all.length]; }
export function inside(poly: P2[], x: number, y: number): boolean { let s = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) s = !s; } return s; }
