/** The logistic map x -> r x (1 - x): orbits, bifurcation diagram, Lyapunov exponent, superstable cycles. */
export const logistic = (r: number, x: number): number => r * x * (1 - x);
export const FEIGENBAUM = 4.669201609102990671853;
/** End of the period doubling cascade. */
export const R_INF = 3.569945671870944;

export function lyapunovLogistic(r: number, n = 2000, settle = 500): number { let x = 0.5123, s = 0; for (let i = 0; i < settle; i++) x = logistic(r, x); for (let i = 0; i < n; i++) { x = logistic(r, x); s += Math.log(Math.max(1e-300, Math.abs(r * (1 - 2 * x)))); } return s / n; }
/** Length of the attracting cycle, or 0 when none up to `max` was found. */
export function period(r: number, max = 64, eps = 1e-7, settle = 20000): number { let x = 0.4; for (let i = 0; i < settle; i++) x = logistic(r, x); const x0 = x; for (let i = 1; i <= max; i++) { x = logistic(r, x); if (Math.abs(x - x0) < eps) return i; } return 0; }
/** Parameter where x = 1/2 belongs to the cycle of length 2^k (k = 0: r = 2). Newton's method on f^(2^k)(1/2) = 1/2. */
export function superstable(k: number): number {
  const R: number[] = [2, 1 + Math.sqrt(5)]; for (let i = 2; i <= k; i++) { const guess = R[i - 1] + (R[i - 1] - R[i - 2]) / FEIGENBAUM, n = 2 ** i; let r = guess; for (let it = 0; it < 30; it++) { let x = 0.5, d = 0; for (let j = 0; j < n; j++) { d = x * (1 - x) + r * (1 - 2 * x) * d; x = logistic(r, x); } const step = (x - 0.5) / d; r -= step; if (Math.abs(step) < 1e-15) break; } R.push(r); } return R[k];
}
/** Where the cycle of length 2^k is born (r1 = 3, r2 = 1 + sqrt 6 ...), accurate values from the literature. */
export const DOUBLINGS = [3, 3.449489742783178, 3.544090359551922, 3.564407266095291, 3.568759419543863, 3.569691609801538, 3.569891259378826];

export interface DiagramRequest { r0: number; r1: number; x0: number; x1: number; w: number; h: number; settle: number; plot: number }
/** Density picture: for every column r, how often the orbit visits each row. Values 0..1 in square-root-like scale, row 0 at the bottom. */
export function diagram(q: DiagramRequest): Float32Array {
  const { w, h } = q, out = new Float32Array(w * h), col = new Float32Array(h), ky = h / (q.x1 - q.x0);
  for (let i = 0; i < w; i++) {
    const r = q.r0 + ((i + 0.5) / w) * (q.r1 - q.r0); let x = 0.5; for (let j = 0; j < q.settle; j++) x = r * x * (1 - x);
    col.fill(0); let max = 0; for (let j = 0; j < q.plot; j++) { x = r * x * (1 - x); const y = Math.floor((x - q.x0) * ky); if (y >= 0 && y < h && ++col[y] > max) max = col[y]; }
    if (max) { const ref = Math.min(max, (q.plot / h) * 6 + 1); for (let y = 0; y < h; y++) if (col[y]) out[y * w + i] = Math.min(1, (col[y] / ref) ** 0.5); }
  }
  return out;
}
