/** Koch curves, Sierpinski's figures, iterated function systems, similarity dimension. */
export type V2 = [number, number];

// ---------------------------------------------------------------- Koch
/** Length of the snowflake (side 1) after n steps, and its area. */
export const kochLength = (n: number): number => 3 * (4 / 3) ** n;
export const kochArea = (n: number): number => (Math.sqrt(3) / 4) * (1 + 0.6 * (1 - (4 / 9) ** n));
/** Share of a segment kept by each of the four pieces when the bump has base angle `a`: 2s + 2s·cos a = 1. */
export const kochShare = (a: number): number => 1 / (2 + 2 * Math.cos(a));
/** n pieces of relative size s: n·s^D = 1. */
export const similarityDimension = (n: number, s: number): number => Math.log(n) / Math.log(1 / s);
/** Solves Σ s_i^D = 1. */
export function moran(s: number[]): number { let lo = 0, hi = 8; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (s.reduce((a, b) => a + b ** m, 0) > 1) lo = m; else hi = m; } return (lo + hi) / 2; }
export interface KochOptions {
  /** Base angle of the bump in radians. */
  angle: number;
  /** Generations; the last one may be partly grown. */
  depth: number;
  /** 1 outwards, -1 inwards, 0 at random. */
  side: number; seed?: number;
  /** Pieces shorter than this are not divided. */
  min?: number;
  /** Visible window: centre and half size. */
  win?: { x: number; y: number; w: number; h: number };
  limit?: number;
}
const coin = (n: number, seed: number): number => { let x = (n ^ Math.imul(seed, 374761393)) >>> 0; x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0; x = Math.imul(x ^ (x >>> 13), 3266489917) >>> 0; return (x >>> 16) & 1 ? 1 : -1; };
/** Subdivides a ring of segments and calls `emit` for every finished piece in order; pieces outside the window come undivided with level -1. Returns the number of visible pieces. */
export function koch(ring: V2[], o: KochOptions, emit: (ax: number, ay: number, bx: number, by: number, level: number) => void): number {
  const S = kochShare(o.angle), H = S * Math.sin(o.angle), min = o.min ?? 0, win = o.win, limit = o.limit ?? 1e6; let count = 0;
  const go = (ax: number, ay: number, bx: number, by: number, n: number, id: number): void => {
    if (count >= limit) return; const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
    if (win) { const cx = (ax + bx) / 2, cy = (ay + by) / 2, q = l * 0.9; if (Math.abs(cx - win.x) > win.w + q || Math.abs(cy - win.y) > win.h + q) { emit(ax, ay, bx, by, -1); return; } }
    const left = o.depth - n; if (left <= 0 || l < min) { count++; emit(ax, ay, bx, by, n); return; }
    const g = Math.min(1, left), side = (o.side || coin(id, o.seed ?? 1)) * g * H, x1 = ax + dx * S, y1 = ay + dy * S, x3 = bx - dx * S, y3 = by - dy * S, x2 = ax + dx / 2 + dy * side, y2 = ay + dy / 2 - dx * side, k = Math.imul(id, 4);
    go(ax, ay, x1, y1, n + 1, k + 1); go(x1, y1, x2, y2, n + 1, k + 2); go(x2, y2, x3, y3, n + 1, k + 3); go(x3, y3, bx, by, n + 1, k + 4);
  };
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; go(a[0], a[1], b[0], b[1], 0, i + 1); }
  return count;
}
/** Regular polygon with side 1 around the origin, counterclockwise, so that "outside" lies to the right of every side. */
export function polygon(n: number): V2[] { const R = 1 / (2 * Math.sin(Math.PI / n)); return Array.from({ length: n }, (_, i) => { const a = Math.PI / 2 + (i / n) * Math.PI * 2 + (n % 2 ? 0 : Math.PI / n); return [Math.cos(a) * R, Math.sin(a) * R] as V2; }); }
/** Walks a pair of dividers with opening `r` along a polyline and returns the places of the needle. */
export function walk(line: V2[], r: number, limit = 100000): V2[] {
  const out: V2[] = [line[0]]; let [x, y] = line[0], i = 0, t = 0;
  while (out.length < limit) {
    let hit = false;
    for (let k = i; k < line.length - 1; k++) {
      const [ax, ay] = line[k], bx = line[k + 1][0] - ax, by = line[k + 1][1] - ay, fx = ax - x, fy = ay - y, a = bx * bx + by * by, b = 2 * (fx * bx + fy * by), d = b * b - 4 * a * (fx * fx + fy * fy - r * r); if (d < 0 || a === 0) continue;
      const u = (-b + Math.sqrt(d)) / (2 * a); if (u < 0 || u > 1 + 1e-9 || (k === i && u <= t + 1e-12)) continue; x = ax + bx * u; y = ay + by * u; i = k; t = u; out.push([x, y]); hit = true; break;
    }
    if (!hit) break;
  }
  return out;
}

// ---------------------------------------------------------------- Sierpinski
const T = Math.sqrt(3) / 2;
export const TRIANGLE: V2[] = [[0, 1], [-T, -0.5], [T, -0.5]];
/** Corners of a regular tetrahedron: every other corner of the cube of half size 1. */
export const TETRA: [number, number, number][] = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
/** Centres of the N^n copies (N corners `v`); each copy is the figure scaled by 2^-n. The digits of the index tell the route. */
export function gasketCentres(v: number[][], n: number): Float64Array {
  const N = v.length, d = v[0].length, M = N ** n, o = new Float64Array(M * d);
  for (let i = 0; i < M; i++) { let q = i, s = 0.5; for (let k = 0; k < n; k++) { const c = v[q % N]; q = Math.floor(q / N); for (let j = 0; j < d; j++) o[i * d + j] += c[j] * s; s /= 2; } } return o;
}
/** Area of the shadow of the tetrahedron TETRA in light of direction m (unit vector): half the sum of its projected faces. */
export const tetraShadow = (m: [number, number, number]): number => TETRA.reduce((s, n) => s + Math.abs(n[0] * m[0] + n[1] * m[1] + n[2] * m[2]), 0);

// ---------------------------------------------------------------- iterated function systems
/** x' = a·x + b·y + e, y' = c·x + d·y + f, chosen with probability p. */
export interface Affine { a: number; b: number; c: number; d: number; e: number; f: number; p: number }
const A = (a: number, b: number, c: number, d: number, e: number, f: number, p: number): Affine => ({ a, b, c, d, e, f, p });
const sim = (s: number, deg: number, e: number, f: number, p = 1): Affine => { const r = (deg * Math.PI) / 180; return A(s * Math.cos(r), -s * Math.sin(r), s * Math.sin(r), s * Math.cos(r), e, f, p); };
export const SYSTEMS: Record<string, Affine[]> = {
  fern: [A(0.85, 0.04, -0.04, 0.85, 0, 1.6, 0.85), A(0.2, -0.26, 0.23, 0.22, 0, 1.6, 0.07), A(-0.15, 0.28, 0.26, 0.24, 0, 0.44, 0.07), A(0, 0, 0, 0.16, 0, 0, 0.01)],
  cyclosorus: [A(0.95, 0.005, -0.005, 0.93, -0.002, 0.5, 0.84), A(0.035, -0.2, 0.16, 0.04, -0.09, 0.02, 0.07), A(-0.04, 0.2, 0.16, 0.04, 0.083, 0.12, 0.07), A(0, 0, 0, 0.25, 0, -0.4, 0.02)],
  maple: [A(0.43, 0.52, -0.45, 0.5, 1.49, -0.75, 0.35), A(0.45, -0.49, 0.47, 0.47, -1.62, -0.74, 0.35), A(0.49, 0, 0, 0.51, 0.02, 1.62, 0.2), A(0.14, 0.01, 0, 0.51, -0.08, -1.31, 0.1)],
  tree: [sim(0.62, 34, 0, 0.36), sim(0.6, -38, 0, 0.32), sim(0.5, 4, 0, 0.42), A(0.02, 0, 0, 0.4, 0, 0, 0.06)],
  dragon: [sim(Math.SQRT1_2, 45, 0, 0), sim(Math.SQRT1_2, 135, 1, 0)],
  levy: [sim(Math.SQRT1_2, 45, 0, 0), sim(Math.SQRT1_2, -45, 0.5, 0.5)],
  spiral: [A(0.787879, -0.424242, 0.242424, 0.859848, 1.758647, 1.408065, 0.9), A(-0.121212, 0.257576, 0.151515, 0.05303, -6.721654, 1.377236, 0.05), A(0.181818, -0.136364, 0.090909, 0.181818, 6.086107, 1.568035, 0.05)],
  gasket: [sim(0.5, 0, 0, 0), sim(0.5, 0, 0.5, 0), sim(0.5, 0, 0.25, 0.5)],
};
export const applyMap = (m: Affine, x: number, y: number): V2 => [m.a * x + m.b * y + m.e, m.c * x + m.d * y + m.f];
export const det = (m: Affine): number => Math.abs(m.a * m.d - m.b * m.c);
/** Largest stretch of a map (its greater singular value). Below 1 the map contracts. */
export function stretch(m: Affine): number { const s = m.a * m.a + m.b * m.b + m.c * m.c + m.d * m.d, d = m.a * m.d - m.b * m.c; return Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * d * d))) / 2); }
/** Probabilities in proportion to the area each map covers, never zero: points are then spread evenly. */
export function weights(m: Affine[], floor = 0.012): number[] { const w = m.map((q) => Math.max(det(q), floor)), s = w.reduce((a, b) => a + b, 0); return w.map((v) => v / s); }
export function chaosGame(m: Affine[], n: number, rnd: () => number, p = m.map((q) => q.p), skip = 30): Float64Array {
  const s = p.reduce((a, b) => a + b, 0), out = new Float64Array(n * 2); let x = 0, y = 0;
  for (let i = -skip; i < n; i++) { let r = rnd() * s, k = 0; while (k < m.length - 1 && (r -= p[k]) > 0) k++; [x, y] = applyMap(m[k], x, y); if (i >= 0) { out[i * 2] = x; out[i * 2 + 1] = y; } }
  return out;
}
/** Repeatable random numbers 0..1. */
export const dice = (seed = 1234567) => (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
/** Box around the attractor (centre, full size), from a short chaos game. */
export function frameOf(m: Affine[], n = 6000): { x: number; y: number; w: number; h: number } {
  const pts = chaosGame(m, n, dice(), weights(m, 0.02)); let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for (let i = 0; i < n; i++) { const x = pts[i * 2], y = pts[i * 2 + 1]; if (!(Math.abs(x) + Math.abs(y) < 1e4)) continue; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
  return Number.isFinite(a + b + c + d) ? { x: (a + b) / 2, y: (c + d) / 2, w: Math.max(1e-3, b - a), h: Math.max(1e-3, d - c) } : { x: 0, y: 0, w: 1, h: 1 };
}
/** Box-counting slope between two grids for a set of points. */
export function boxDimension(p: ArrayLike<number>, coarse: number, fine: number): number { const n = (e: number) => { const s = new Set<string>(); for (let i = 0; i < p.length; i += 2) s.add(`${Math.floor(p[i] / e)},${Math.floor(p[i + 1] / e)}`); return s.size; }; return Math.log(n(fine) / n(coarse)) / Math.log(coarse / fine); }
