/** Linear algebra in four dimensions. No rendering dependencies. Matrices are column-major, 16 numbers. */
export type V4 = [number, number, number, number];
export type M4 = Float64Array;
/** The six coordinate planes of 4D space, in the order XY, XZ, XW, YZ, YW, ZW. */
export const PLANES: [number, number][] = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
export const PLANE_NAMES = ['XY', 'XZ', 'XW', 'YZ', 'YW', 'ZW'] as const;

export const identity4 = (): M4 => { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
export const dot4 = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
export const len4 = (a: ArrayLike<number>): number => Math.sqrt(dot4(a, a));
export const norm4 = (a: V4): V4 => { const l = len4(a) || 1; return [a[0] / l, a[1] / l, a[2] / l, a[3] / l]; };
export const dist4 = (a: ArrayLike<number>, b: ArrayLike<number>): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]);

/** Multiplies m from the left by a rotation through `angle` in the plane spanned by axes i and j (in place). */
export function rotatePlane(m: M4, i: number, j: number, angle: number): M4 {
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let k = 0; k < 4; k++) { const a = m[k * 4 + i], b = m[k * 4 + j]; m[k * 4 + i] = c * a - s * b; m[k * 4 + j] = s * a + c * b; }
  return m;
}
export function apply4(m: ArrayLike<number>, p: ArrayLike<number>, out: V4 = [0, 0, 0, 0]): V4 {
  const [x, y, z, w] = [p[0], p[1], p[2], p[3]];
  for (let i = 0; i < 4; i++) out[i] = m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i] * w;
  return out;
}
export function mul4(a: M4, b: M4): M4 {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
/** Removes rounding drift: modified Gram-Schmidt on the columns. */
export function orthonormalize4(m: M4): M4 {
  for (let c = 0; c < 4; c++) {
    for (let p = 0; p < c; p++) { let d = 0; for (let r = 0; r < 4; r++) d += m[c * 4 + r] * m[p * 4 + r]; for (let r = 0; r < 4; r++) m[c * 4 + r] -= d * m[p * 4 + r]; }
    let l = 0; for (let r = 0; r < 4; r++) l += m[c * 4 + r] ** 2; l = Math.sqrt(l) || 1; for (let r = 0; r < 4; r++) m[c * 4 + r] /= l;
  }
  return m;
}
export function det4(m: ArrayLike<number>): number {
  const a = Array.from({ length: 4 }, (_, r) => Array.from({ length: 4 }, (_, c) => m[c * 4 + r])); let d = 1;
  for (let c = 0; c < 4; c++) {
    let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-14) return 0; if (p !== c) { [a[p], a[c]] = [a[c], a[p]]; d = -d; }
    d *= a[c][c]; for (let r = c + 1; r < 4; r++) { const f = a[r][c] / a[c][c]; for (let k = c; k < 4; k++) a[r][k] -= f * a[c][k]; }
  }
  return d;
}
/** Perspective projection from a 4D eye at distance D on the w axis; D = Infinity is orthographic. The unit 3-sphere fills the unit ball. */
export function project4(p: ArrayLike<number>, D: number): [number, number, number] {
  const k = D === Infinity ? 1 : Math.sqrt(Math.max(1e-6, D * D - 1)) / (D - p[3]);
  return [p[0] * k, p[1] * k, p[2] * k];
}
/** Deterministic random numbers for reproducible exhibits. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
