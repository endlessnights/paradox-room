/** Rows of pendulums that feel each other: through springs, or through a board that is free to roll (Huygens' clocks). */

/** n equal pendulums, neighbours joined by springs. Angles in radians; rates in 1/s^2. */
export class SpringRow {
  /** (g / l) and (spring torque / inertia). */
  w2 = 12; kappa = 0.6; damp = 0; linear = false;
  /** Index held by the visitor, -1 = none. */
  held = -1; heldAngle = 0;
  readonly a: Float64Array; readonly v: Float64Array; private f: Float64Array;
  constructor(readonly n: number) { this.a = new Float64Array(n); this.v = new Float64Array(n); this.f = new Float64Array(n); }
  private force(): void { const { n, a, v, f, w2, kappa, damp } = this; for (let i = 0; i < n; i++) { let q = -w2 * (this.linear ? a[i] : Math.sin(a[i])) - damp * v[i]; if (i) q += kappa * (a[i - 1] - a[i]); if (i + 1 < n) q += kappa * (a[i + 1] - a[i]); f[i] = q; } }
  /** Velocity Verlet: time reversible, energy error stays bounded. */
  step(h: number): void {
    const { n, a, v, f } = this; this.force(); for (let i = 0; i < n; i++) { v[i] += 0.5 * h * f[i]; a[i] += h * v[i]; }
    if (this.held >= 0 && this.held < n) { v[this.held] += ((this.heldAngle - a[this.held]) / h - v[this.held]) * Math.min(1, h * 60); a[this.held] += (this.heldAngle - a[this.held]) * Math.min(1, h * 60); }
    this.force(); for (let i = 0; i < n; i++) v[i] += 0.5 * h * f[i];
  }
  /** Energy per unit inertia of pendulum i, without the springs. */
  own(i: number): number { return 0.5 * this.v[i] ** 2 + this.w2 * (this.linear ? this.a[i] ** 2 / 2 : 1 - Math.cos(this.a[i])); }
  energy(): number { let e = 0; for (let i = 0; i < this.n; i++) { e += this.own(i); if (i) e += 0.5 * this.kappa * (this.a[i] - this.a[i - 1]) ** 2; } return e; }
  /** Seconds for the swing to travel from one of two pendulums to the other and back. */
  get beat(): number { return (2 * Math.PI) / (Math.sqrt(this.w2 + 2 * this.kappa) - Math.sqrt(this.w2)); }
}

/**
 * Metronomes on a light board that rolls freely (Pantaleone, Am. J. Phys. 70, 992 (2002)).
 * Every metronome has an escapement modelled as van der Pol friction that keeps its swing near `amp`;
 * the board moves so that the common centre of mass stays at rest, apart from rolling friction.
 */
export class Metronomes {
  /** beta = pendulum mass / total mass: strength of coupling. `drag` damps the board. */
  beta = 0.012; mu = 0.25; amp = 0.5; drag = 0.6;
  readonly a: Float64Array; readonly v: Float64Array; readonly w: Float64Array;
  /** Board position and speed in units of pendulum length. */
  x = 0; u = 0; locked = false; held = -1; heldAngle = 0;
  constructor(readonly n: number, freqs: ArrayLike<number>) { this.a = new Float64Array(n); this.v = new Float64Array(n); this.w = Float64Array.from({ length: n }, (_, i) => freqs[i]); }
  step(h: number): void {
    const { n, a, v, w, beta, mu, amp } = this; let num = 0, den = 1; const f = new Float64Array(n);
    for (let i = 0; i < n; i++) { const s = Math.sin(a[i]), c = Math.cos(a[i]); f[i] = -w[i] * w[i] * s - mu * w[i] * ((a[i] / amp) ** 2 - 1) * v[i]; num -= beta * (c * f[i] - s * v[i] * v[i]); den -= beta * c * c; }
    const acc = this.locked ? 0 : (num - this.drag * this.u - 0.8 * this.x) / den;
    for (let i = 0; i < n; i++) { v[i] += h * (f[i] - Math.cos(a[i]) * acc); a[i] += h * v[i]; }
    if (this.held >= 0 && this.held < n) { const k = Math.min(1, h * 60); v[this.held] += ((this.heldAngle - a[this.held]) * 12 - v[this.held]) * k; }
    if (this.locked) { this.u = 0; this.x *= 1 - Math.min(1, 4 * h); } else { this.u += h * acc; this.x += h * this.u; }
  }
  phase(i: number): number { return Math.atan2(-this.v[i] / this.w[i], this.a[i]); }
  /** 1 = all tick together, 0 = spread evenly. */
  order(): number { let c = 0, s = 0; for (let i = 0; i < this.n; i++) { const p = this.phase(i); c += Math.cos(p); s += Math.sin(p); } return Math.hypot(c, s) / this.n; }
}
