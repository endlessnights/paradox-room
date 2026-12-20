/**
 * Newton's cradle: n balls on strings, each a pendulum in one plane. Between hits they swing freely;
 * hits happen one after another between neighbours, with a coefficient of restitution e.
 */
export interface Hit { i: number; speed: number }
export class Cradle {
  g = 9.81; e = 1; air = 0;
  readonly a: Float64Array; readonly v: Float64Array; readonly m: Float64Array;
  /** Balls the hand keeps: every ball below `grabLo` ... `grabHi` follows `handAngle`. -1 = free. */
  grabLo = -1; grabHi = -1; handAngle = 0;
  /** Filled by `step`, cleared by the caller. */
  readonly hits: Hit[] = [];
  private pa: Float64Array; private pv: Float64Array;
  /** Ball radius, string length (pivot to centre) and the tiny gap between resting balls, metres. */
  constructor(readonly n: number, readonly r: number, readonly L: number, readonly gap = 2e-5) { this.a = new Float64Array(n); this.v = new Float64Array(n); this.m = new Float64Array(n).fill(1); this.pa = new Float64Array(n); this.pv = new Float64Array(n); }
  /** Rest position of ball i along the row. */
  rest(i: number): number { return (i - (this.n - 1) / 2) * (2 * this.r + this.gap); }
  x(i: number): number { return this.rest(i) + this.L * Math.sin(this.a[i]); }
  private dist(i: number): number { const dx = this.x(i + 1) - this.x(i), dy = this.L * (Math.cos(this.a[i]) - Math.cos(this.a[i + 1])); return Math.hypot(dx, dy) * Math.sign(dx || 1) - 2 * this.r; }
  private held(i: number): boolean { return this.grabLo >= 0 && i >= this.grabLo && i <= this.grabHi; }
  private swing(h: number): void {
    const { n, a, v } = this, k = this.g / this.L;
    for (let i = 0; i < n; i++) {
      if (this.held(i)) { const w = Math.max(-8, Math.min(8, (this.handAngle - a[i]) * 25)); v[i] = w; a[i] += w * h; continue; }
      const f0 = -k * Math.sin(a[i]) - this.air * v[i], vm = v[i] + 0.5 * h * f0; a[i] += h * vm; v[i] = (vm - 0.5 * h * k * Math.sin(a[i])) / (1 + 0.5 * h * this.air);
    }
  }
  /** Solves every contact of approaching neighbours, one after another. */
  private collide(): void {
    const { n, v, m } = this; let guard = 0, again = true;
    while (again && guard++ < 400) {
      again = false;
      for (let i = 0; i + 1 < n; i++) {
        if (this.dist(i) > 1e-9) continue; const rel = v[i] - v[i + 1]; if (rel <= 1e-9) continue;
        const hi = this.held(i), hj = this.held(i + 1); if (hi && hj) continue;
        const e = rel * this.L < 0.004 ? 0 : this.e, ma = hi ? 1e9 : m[i], mb = hj ? 1e9 : m[i + 1], j = ((1 + e) * rel) / (1 / ma + 1 / mb);
        v[i] -= j / ma; v[i + 1] += j / mb; if (rel * this.L > 0.01) this.hits.push({ i, speed: rel * this.L }); again = true;
        // Let the pair separate by the resting gap, so the next ball is hit a moment later, not at the same instant.
      }
    }
  }
  /** Advances by h; contact times are found by bisection. */
  step(h: number): void {
    const { a, v, pa, pv, n } = this; let left = h, guard = 0;
    while (left > 1e-12 && guard++ < 60) {
      pa.set(a); pv.set(v); this.swing(left); let bad = false;
      for (let i = 0; i + 1 < n; i++) if (this.dist(i) < -1e-9 && v[i] > v[i + 1]) { bad = true; break; }
      if (!bad) { this.collide(); return; }
      let lo = 0, hi = left;
      for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; a.set(pa); v.set(pv); this.swing(mid); let pen = false; for (let i = 0; i + 1 < n; i++) if (this.dist(i) < -1e-10 && v[i] > v[i + 1]) { pen = true; break; } if (pen) hi = mid; else lo = mid; }
      a.set(pa); v.set(pv); this.swing(hi); left -= hi; this.collide();
    }
  }
  energy(): number { let s = 0; for (let i = 0; i < this.n; i++) s += this.m[i] * (0.5 * (this.L * this.v[i]) ** 2 + this.g * this.L * (1 - Math.cos(this.a[i]))); return s; }
  momentum(): number { let s = 0; for (let i = 0; i < this.n; i++) s += this.m[i] * this.L * this.v[i] * Math.cos(this.a[i]); return s; }
}
