/** A stretched string on a grid: explicit wave equation with friction. Ends: 'fixed', 'free' or 'open' (swallows the wave). */
export type End = 'fixed' | 'free' | 'open';
export class String1D {
  readonly y: Float64Array; readonly v: Float64Array; private old: Float64Array; end: End = 'fixed'; loss = 0.05; /** Extra smoothing friction, hits short waves. */ fine = 0.0004;
  constructor(readonly n: number, readonly length: number) { this.y = new Float64Array(n + 1); this.v = new Float64Array(n + 1); this.old = new Float64Array(n + 1); }
  /** One step of h seconds at wave speed c; `left` = forced position of the left end. `hold` = node in somebody's hand. */
  step(h: number, c: number, left = 0, hold = -1, at = 0, damp = -1): void {
    const { y, v, n } = this, dx = this.length / n, k = (c * c) / (dx * dx), f = this.fine * k, o = this.old; o.set(v); for (let i = 1; i < n; i++) v[i] += h * (k * (y[i + 1] - 2 * y[i] + y[i - 1]) + f * (o[i + 1] - 2 * o[i] + o[i - 1]) - this.loss * o[i]);
    if (this.end === 'fixed') { v[n] = 0; y[n] *= 1 - Math.min(1, 20 * h); } else if (this.end === 'free') v[n] += h * (2 * k * (y[n - 1] - y[n]) + 2 * f * (o[n - 1] - o[n]) - this.loss * o[n]); else v[n] = (-c * (y[n] - y[n - 1])) / dx;
    if (damp > 0) for (let i = Math.max(1, damp - 2); i <= Math.min(n - 1, damp + 2); i++) v[i] *= 1 - Math.min(1, 60 * h);
    for (let i = 1; i <= n; i++) y[i] += h * v[i]; y[0] = left; v[0] = 0; if (hold > 0) { y[hold] = at; v[hold] = 0; }
  }
  energy(c: number): number { const dx = this.length / this.n; let e = 0; for (let i = 0; i <= this.n; i++) e += this.v[i] ** 2 * (i === 0 || i === this.n ? 0.5 : 1); for (let i = 0; i < this.n; i++) e += (c * (this.y[i + 1] - this.y[i]) / dx) ** 2; return (e * dx) / 2; }
  /** Strength of the first m modes (both ends fixed, or the right end free). */
  modes(m: number, out: Float64Array, c = 1): Float64Array { const free = this.end === 'free'; for (let k = 0; k < m; k++) { const q = ((free ? k + 0.5 : k + 1) * Math.PI) / this.n, w = (q * this.n * c) / this.length; let a = 0, b = 0; for (let i = 1; i < this.n; i++) { const s = Math.sin(q * i); a += s * this.y[i]; b += s * this.v[i]; } out[k] = (2 / this.n) * Math.hypot(a, b / w); } return out; }
}
export const stringSpeed = (tension: number, mu: number): number => Math.sqrt(tension / mu);
export const harmonic = (n: number, c: number, L: number, end: End = 'fixed'): number => ((end === 'free' ? n - 0.5 : n) * c) / (2 * L);
