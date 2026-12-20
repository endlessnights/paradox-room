/**
 * Planar gravitational N-body problem (G = 1) with an adaptive Dormand-Prince 5(4) integrator.
 * State layout: [x0, y0, x1, y1 ..., vx0, vy0, ...].
 */
export class NBody {
  /** Plummer softening length; 0 = pure Newton. */
  soft = 0;
  tol = 1e-11;
  /** Closest approach since the last call of `reset`, and number of steps used by the last `advance`. */
  steps = 0; h = 1e-3;
  private k: Float64Array[]; private tmp: Float64Array; private out: Float64Array;
  constructor(readonly n: number, public m: Float64Array) { this.k = Array.from({ length: 7 }, () => new Float64Array(4 * n)); this.tmp = new Float64Array(4 * n); this.out = new Float64Array(4 * n); }
  derive(s: Float64Array, o: Float64Array): void {
    const { n, m } = this, v = 2 * n, e = this.soft * this.soft; for (let i = 0; i < v; i++) { o[i] = s[v + i]; o[v + i] = 0; }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const dx = s[2 * j] - s[2 * i], dy = s[2 * j + 1] - s[2 * i + 1], r2 = dx * dx + dy * dy + e, w = 1 / (r2 * Math.sqrt(r2) + 1e-300); o[v + 2 * i] += m[j] * w * dx; o[v + 2 * i + 1] += m[j] * w * dy; o[v + 2 * j] -= m[i] * w * dx; o[v + 2 * j + 1] -= m[i] * w * dy; }
  }
  /** Advances by dt with automatic steps. Returns false when the step limit was hit (a near collision): the rest of dt is dropped. */
  advance(s: Float64Array, dt: number, maxSteps = 4000): boolean {
    const { k, tmp, out } = this, N = s.length; let t = 0; this.steps = 0;
    while (t < dt) {
      if (this.steps++ >= maxSteps) return false;
      let h = Math.min(this.h, dt - t); const last = h < this.h;
      this.derive(s, k[0]);
      for (let q = 1; q < 7; q++) { const a = A[q]; for (let i = 0; i < N; i++) { let v = 0; for (let j = 0; j < q; j++) v += a[j] * k[j][i]; tmp[i] = s[i] + h * v; } if (q === 6) out.set(tmp); this.derive(tmp, k[q]); }
      let err = 0; for (let i = 0; i < N; i++) { let e = 0; for (let j = 0; j < 7; j++) e += E[j] * k[j][i]; const sc = this.tol * (1 + Math.abs(s[i])); err = Math.max(err, Math.abs(h * e) / sc); }
      if (err <= 1 || h < 1e-12) { t += h; s.set(out); if (!last || err > 0.2) this.h = h * Math.min(4, 0.9 * Math.max(err, 1e-9) ** -0.2); } else this.h = h * Math.max(0.15, 0.9 * err ** -0.2);
      if (!Number.isFinite(this.h)) { this.h = 1e-4; return false; }
    }
    return true;
  }
  energy(s: ArrayLike<number>): number {
    const { n, m } = this, v = 2 * n, e = this.soft * this.soft; let E0 = 0; for (let i = 0; i < n; i++) { E0 += 0.5 * m[i] * (s[v + 2 * i] ** 2 + s[v + 2 * i + 1] ** 2); for (let j = i + 1; j < n; j++) E0 -= (m[i] * m[j]) / Math.sqrt((s[2 * i] - s[2 * j]) ** 2 + (s[2 * i + 1] - s[2 * j + 1]) ** 2 + e); } return E0;
  }
  momentum(s: ArrayLike<number>): [number, number, number] { const { n, m } = this, v = 2 * n; let x = 0, y = 0, l = 0; for (let i = 0; i < n; i++) { x += m[i] * s[v + 2 * i]; y += m[i] * s[v + 2 * i + 1]; l += m[i] * (s[2 * i] * s[v + 2 * i + 1] - s[2 * i + 1] * s[v + 2 * i]); } return [x, y, l]; }
}
const A = [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];

export interface Orbit3 { m: [number, number, number]; s: number[]; /** Period, if the orbit closes. */ T?: number; /** Half size of the picture in model units. */ size: number; pace: number }
/** Equal masses at (-1, 0), (1, 0), (0, 0) with velocities (a, b), (a, b), (-2a, -2b): the family of Suvakov and Dmitrasinovic (2013). */
const zero = (a: number, b: number, T: number, size: number, pace: number): Orbit3 => ({ m: [1, 1, 1], s: [-1, 0, 1, 0, 0, 0, a, b, a, b, -2 * a, -2 * b], T, size, pace });
const lag = (r: number, k: number): number[] => { const w = k * Math.sqrt(3 / (Math.sqrt(3) * r) ** 3), p: number[] = [], v: number[] = []; for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + (i * 2 * Math.PI) / 3; p.push(r * Math.cos(a), r * Math.sin(a)); v.push(-w * r * Math.sin(a), w * r * Math.cos(a)); } return [...p, ...v]; };
export const ORBITS = {
  eight: { m: [1, 1, 1], s: [-0.97000436, 0.24308753, 0.97000436, -0.24308753, 0, 0, 0.466203685, 0.43236573, 0.466203685, 0.43236573, -0.93240737, -0.86473146], T: 6.32591398, size: 1.15, pace: 1.3 },
  lagrange: { m: [1, 1, 1], s: lag(0.85, 1), T: (2 * Math.PI) / Math.sqrt(3 / (Math.sqrt(3) * 0.85) ** 3), size: 1.15, pace: 1.3 },
  pythagoras: { m: [3, 4, 5], s: [1, 3, -2, -1, 1, -1, 0, 0, 0, 0, 0, 0], size: 3.6, pace: 1.6 },
  butterfly: zero(0.30689, 0.12551, 6.2356, 1.25, 1.2),
  moth: zero(0.46444, 0.39606, 14.8939, 1.35, 1.4),
  yinyang: zero(0.51394, 0.30474, 17.3284, 1.25, 1.4),
  goggles: zero(0.0833, 0.12789, 10.4668, 1.2, 1.2),
  dragonfly: zero(0.08058, 0.58884, 21.271, 1.35, 1.5),
} satisfies Record<string, Orbit3>;
export type OrbitName = keyof typeof ORBITS;
