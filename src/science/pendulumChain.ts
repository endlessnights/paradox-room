/**
 * Planar chain of n point masses on massless rigid rods (n = 1..6): simple, double, triple pendulum and so on.
 * Angles are measured from the downward vertical, x to the right, y up, pivot at the origin.
 * State layout: [angle 0..n-1, angular velocity 0..n-1].
 */
export type Method = 'rk4' | 'euler';

export class PendulumChain {
  g = 9.81;
  /** Friction in the hinges: torque = -damp * relative angular velocity, N m s. */
  damp = 0;
  readonly m: Float64Array; readonly l: Float64Array;
  /** Pull of the visitor's hand: a spring from bob `hold` to (hx, hy). -1 = nobody holds it. */
  hold = -1; hx = 0; hy = 0; holdK = 0; holdC = 0;
  private A: Float64Array; private b: Float64Array; private S: Float64Array; private C: Float64Array; private mu: Float64Array;
  private k1: Float64Array; private k2: Float64Array; private k3: Float64Array; private k4: Float64Array; private t: Float64Array;
  constructor(readonly n: number, masses: ArrayLike<number>, lengths: ArrayLike<number>) {
    this.m = Float64Array.from({ length: n }, (_, i) => masses[i]); this.l = Float64Array.from({ length: n }, (_, i) => lengths[i]);
    this.A = new Float64Array(n * n); this.b = new Float64Array(n); this.S = new Float64Array(n); this.C = new Float64Array(n); this.mu = new Float64Array(n);
    this.k1 = new Float64Array(2 * n); this.k2 = new Float64Array(2 * n); this.k3 = new Float64Array(2 * n); this.k4 = new Float64Array(2 * n); this.t = new Float64Array(2 * n);
  }

  /** Time derivative of a state: angular velocities and accelerations from the Lagrange equations. */
  derive(s: Float64Array, out: Float64Array): void {
    const { n, A, b, S, C, mu, m, l, g, damp } = this;
    let sum = 0; for (let i = n - 1; i >= 0; i--) { sum += m[i]; mu[i] = sum; }
    for (let i = 0; i < n; i++) { S[i] = Math.sin(s[i]); C[i] = Math.cos(s[i]); }
    for (let i = 0; i < n; i++) {
      let r = -mu[i] * g * l[i] * S[i];
      for (let j = 0; j < n; j++) {
        const k = mu[i > j ? i : j] * l[i] * l[j], w = s[n + j];
        A[i * n + j] = k * (C[i] * C[j] + S[i] * S[j]);
        if (j !== i) r -= k * (S[i] * C[j] - C[i] * S[j]) * w * w;
      }
      if (damp) { r -= damp * (s[n + i] - (i ? s[n + i - 1] : 0)); if (i + 1 < n) r -= damp * (s[n + i] - s[n + i + 1]); }
      b[i] = r;
    }
    if (this.hold >= 0) {
      let x = 0, y = 0, vx = 0, vy = 0; for (let i = 0; i <= this.hold; i++) { x += l[i] * S[i]; y -= l[i] * C[i]; vx += l[i] * C[i] * s[n + i]; vy += l[i] * S[i] * s[n + i]; }
      const fx = this.holdK * (this.hx - x) - this.holdC * vx, fy = this.holdK * (this.hy - y) - this.holdC * vy;
      for (let i = 0; i <= this.hold; i++) b[i] += l[i] * (fx * C[i] + fy * S[i]);
    }
    // The mass matrix is symmetric and positive definite: elimination without pivoting is safe.
    for (let k = 0; k < n; k++) for (let i = k + 1; i < n; i++) { const f = A[i * n + k] / A[k * n + k]; if (!f) continue; for (let j = k; j < n; j++) A[i * n + j] -= f * A[k * n + j]; b[i] -= f * b[k]; }
    for (let i = n - 1; i >= 0; i--) { let r = b[i]; for (let j = i + 1; j < n; j++) r -= A[i * n + j] * out[n + j]; out[n + i] = r / A[i * n + i]; }
    for (let i = 0; i < n; i++) out[i] = s[n + i];
  }

  /** One step of length h, in place. */
  step(s: Float64Array, h: number, method: Method = 'rk4'): void {
    const { k1, k2, k3, k4, t } = this, N = 2 * this.n;
    if (method === 'euler') { this.derive(s, k1); for (let i = 0; i < N; i++) s[i] += h * k1[i]; return; }
    this.derive(s, k1); for (let i = 0; i < N; i++) t[i] = s[i] + 0.5 * h * k1[i];
    this.derive(t, k2); for (let i = 0; i < N; i++) t[i] = s[i] + 0.5 * h * k2[i];
    this.derive(t, k3); for (let i = 0; i < N; i++) t[i] = s[i] + h * k3[i];
    this.derive(t, k4); for (let i = 0; i < N; i++) s[i] += (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }

  /** Kinetic plus potential energy, J; zero level at the pivot. */
  energy(s: ArrayLike<number>): number {
    let y = 0, vx = 0, vy = 0, e = 0; const n = this.n;
    for (let i = 0; i < n; i++) { const c = Math.cos(s[i]), q = Math.sin(s[i]), w = s[n + i], l = this.l[i]; y -= l * c; vx += l * c * w; vy += l * q * w; e += this.m[i] * (0.5 * (vx * vx + vy * vy) + this.g * y); }
    return e;
  }
  /** Lowest possible energy: everything hangs still. */
  get floorEnergy(): number { let y = 0, e = 0; for (let i = 0; i < this.n; i++) { y -= this.l[i]; e += this.m[i] * this.g * y; } return e; }
  /** Writes x, y of every bob. */
  positions(s: ArrayLike<number>, out: Float64Array | number[]): void { let x = 0, y = 0; for (let i = 0; i < this.n; i++) { x += this.l[i] * Math.sin(s[i]); y -= this.l[i] * Math.cos(s[i]); out[2 * i] = x; out[2 * i + 1] = y; } }
}
export const wrapAngle = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
