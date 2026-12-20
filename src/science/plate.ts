/**
 * Free vibrations of a thin elastic plate with free edges (Ritz method with Legendre polynomials).
 * The plate has unit half-width: x, y in -1..1; `lambda` is w * L^2 * sqrt(rho h / D) for the full side or diameter L = 2.
 */
import { jacobiEigen } from './eigen';

export type PlateShape = 'square' | 'disc' | 'triangle';
export interface PlateModes { lambda: Float64Array; /** modes.length * n * n values on a grid of cell centres, each with mean square 1 over the plate. */ shape: Float32Array; n: number; inside: Uint8Array }
export const inPlate = (s: PlateShape, x: number, y: number): boolean => s === 'square' ? Math.abs(x) <= 1 && Math.abs(y) <= 1 : s === 'disc' ? x * x + y * y <= 1 : y >= -0.5 && Math.abs(x) * 1.7320508 + y <= 1;

/** Legendre polynomials P0..Pm and their first two derivatives at x, scaled to unit mean square on -1..1. */
export function legendre(m: number, x: number): { p: Float64Array; d: Float64Array; s: Float64Array } {
  const p = new Float64Array(m + 1), d = new Float64Array(m + 1), s = new Float64Array(m + 1); p[0] = 1; if (m > 0) { p[1] = x; d[1] = 1; }
  for (let k = 2; k <= m; k++) { p[k] = ((2 * k - 1) * x * p[k - 1] - (k - 1) * p[k - 2]) / k; d[k] = d[k - 2] + (2 * k - 1) * p[k - 1]; s[k] = s[k - 2] + (2 * k - 1) * d[k - 1]; }
  for (let k = 0; k <= m; k++) { const c = Math.sqrt(2 * k + 1); p[k] *= c; d[k] *= c; s[k] *= c; } return { p, d, s };
}
/** Gauss-Legendre nodes and weights. */
export function gauss(n: number): { x: Float64Array; w: Float64Array } {
  const x = new Float64Array(n), w = new Float64Array(n); for (let i = 0; i < n; i++) { let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5)), dp = 1; for (let it = 0; it < 60; it++) { let a = 1, b = 0; for (let k = 1; k <= n; k++) { const c = b; b = a; a = ((2 * k - 1) * z * b - (k - 1) * c) / k; } dp = (n * (z * a - b)) / (z * z - 1); const e = a / dp; z -= e; if (Math.abs(e) < 1e-15) break; } x[i] = z; w[i] = 2 / ((1 - z * z) * dp * dp); } return { x, w };
}
/** Quadrature points inside the shape: x, y, weight. */
function points(shape: PlateShape, n: number): [number, number, number][] {
  const g = gauss(n), out: [number, number, number][] = [];
  if (shape === 'square') for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push([g.x[i], g.x[j], g.w[i] * g.w[j]]);
  else if (shape === 'disc') { const m = 2 * n; for (let j = 0; j < n; j++) { const r = (g.x[j] + 1) / 2; for (let i = 0; i < m; i++) { const a = ((i + 0.5) / m) * 2 * Math.PI; out.push([r * Math.cos(a), r * Math.sin(a), ((g.w[j] / 2) * r * 2 * Math.PI) / m]); } } }
  else for (let j = 0; j < n; j++) { const y = -0.5 + 0.75 * (g.x[j] + 1), h = (1 - y) / 1.7320508; for (let i = 0; i < n; i++) out.push([g.x[i] * h, y, g.w[i] * h * g.w[j] * 0.75]); }
  return out;
}
/** The lowest modes of the plate; rigid motions are left out. `deg` is the highest power in each direction. */
export function plateModes(shape: PlateShape, grid: number, count: number, nu = 0.3, deg = 14): PlateModes {
  const q = points(shape, deg + 4), area = q.reduce((a, p) => a + p[2], 0), all: { l: number; c: Float64Array; b: [number, number][] }[] = [];
  const classes: ((i: number, j: number) => boolean)[] = shape === 'triangle' ? [(i) => i % 2 === 0, (i) => i % 2 === 1] : [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => (i: number, j: number) => i % 2 === a && j % 2 === b);
  for (const on of classes) {
    const b: [number, number][] = []; for (let i = 0; i <= deg; i++) for (let j = 0; j <= deg; j++) if (on(i, j) && (shape === 'square' || i + j <= deg + (shape === 'disc' ? 2 : 0))) b.push([i, j]); const n = b.length, K = new Float64Array(n * n), M = new Float64Array(n * n), f = new Float64Array(n), xx = new Float64Array(n), yy = new Float64Array(n), xy = new Float64Array(n);
    for (const [x, y, w] of q) { const X = legendre(deg, x), Y = legendre(deg, y); for (let a = 0; a < n; a++) { const [i, j] = b[a]; f[a] = X.p[i] * Y.p[j]; xx[a] = X.s[i] * Y.p[j]; yy[a] = X.p[i] * Y.s[j]; xy[a] = X.d[i] * Y.d[j]; } const W = w / area; for (let a = 0; a < n; a++) for (let c = 0; c <= a; c++) { M[a * n + c] += W * f[a] * f[c]; K[a * n + c] += W * (xx[a] * xx[c] + yy[a] * yy[c] + nu * (xx[a] * yy[c] + yy[a] * xx[c]) + 2 * (1 - nu) * xy[a] * xy[c]); } }
    // Cholesky M = G G^T, then the ordinary eigenproblem of G^-1 K G^-T
    for (let a = 0; a < n; a++) for (let c = 0; c <= a; c++) { let s = M[a * n + c]; for (let k = 0; k < c; k++) s -= M[a * n + k] * M[c * n + k]; M[a * n + c] = a === c ? Math.sqrt(Math.max(s, 1e-18)) : s / M[c * n + c]; } for (let a = 0; a < n; a++) for (let c = 0; c < a; c++) K[c * n + a] = K[a * n + c];
    for (let c = 0; c < n; c++) for (let a = 0; a < n; a++) { let s = K[a * n + c]; for (let k = 0; k < a; k++) s -= M[a * n + k] * K[k * n + c]; K[a * n + c] = s / M[a * n + a]; } for (let a = 0; a < n; a++) for (let c = 0; c < n; c++) { let s = K[a * n + c]; for (let k = 0; k < c; k++) s -= M[c * n + k] * K[a * n + k]; K[a * n + c] = s / M[c * n + c]; }
    const { values, vectors } = jacobiEigen(K, n); for (let m = 0; m < n; m++) { if (values[m] < 1e-3) continue; const c = new Float64Array(n); for (let a = n - 1; a >= 0; a--) { let s = vectors[a * n + m]; for (let k = a + 1; k < n; k++) s -= M[k * n + a] * c[k]; c[a] = s / M[a * n + a]; } all.push({ l: 4 * Math.sqrt(values[m]), c, b }); }
  }
  all.sort((a, b) => a.l - b.l); const use = all.slice(0, count), out = new Float32Array(use.length * grid * grid), inside = new Uint8Array(grid * grid), L = Array.from({ length: grid }, (_, i) => legendre(deg, ((i + 0.5) / grid) * 2 - 1).p);
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) inside[j * grid + i] = inPlate(shape, ((i + 0.5) / grid) * 2 - 1, ((j + 0.5) / grid) * 2 - 1) ? 1 : 0;
  use.forEach((m, k) => { const C = new Float64Array((deg + 1) ** 2); m.b.forEach(([i, j], a) => { C[j * (deg + 1) + i] = m.c[a]; }); const row = new Float64Array(deg + 1); for (let y = 0; y < grid; y++) { for (let i = 0; i <= deg; i++) { let s = 0; for (let j = 0; j <= deg; j++) s += C[j * (deg + 1) + i] * L[y][j]; row[i] = s; } for (let x = 0; x < grid; x++) { let s = 0; for (let i = 0; i <= deg; i++) s += row[i] * L[x][i]; out[(k * grid + y) * grid + x] = Math.max(-9, Math.min(9, s)); } } });
  return { lambda: Float64Array.from(use, (m) => m.l), shape: out, n: grid, inside };
}
/** Frequency in hertz of a mode of a plate with side (diameter) L metres, thickness h metres. Defaults: brass. */
export const plateFrequency = (lambda: number, L: number, h: number, E = 1e11, rho = 8500, nu = 0.33): number => (lambda / (2 * Math.PI * L * L)) * Math.sqrt((E * h * h) / (12 * (1 - nu * nu) * rho));
/** Steady response to a force of frequency w at one point: in-phase and quarter-turn parts of each mode. `at` = value of each mode there. */
export function response(w: number, freq: ArrayLike<number>, at: ArrayLike<number>, loss: number): { re: Float64Array; im: Float64Array } { const n = freq.length, re = new Float64Array(n), im = new Float64Array(n); for (let i = 0; i < n; i++) { const a = freq[i] * freq[i] - w * w, b = loss * freq[i] * w, d = a * a + b * b; re[i] = (at[i] * a * w * w) / d; im[i] = (-at[i] * b * w * w) / d; } return { re, im }; }
