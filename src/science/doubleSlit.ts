/**
 * One particle and two slits: paraxial (Fresnel) amplitude behind each slit, the probability on a screen
 * with a which-path detector of any strength, and sampling of single hits. Lengths in millimetres.
 */
export type Cx = [number, number];

/** Fresnel integrals C(x), S(x) with the kernel exp(i pi t^2 / 2). Series for small x, continued fraction otherwise. */
export function fresnelCS(x: number): Cx {
  const a = Math.abs(x), s = Math.sign(x); if (a < 1e-9) return [x, 0];
  if (a < 1.6) {
    const p = (Math.PI / 2) * a * a; let term = a, C = 0, S = 0; // term = a * p^k / k!
    for (let k = 0; k < 40; k++) { const v = term / (2 * k + 1); if (k % 4 === 0) C += v; else if (k % 4 === 1) S += v; else if (k % 4 === 2) C -= v; else S -= v; term *= p / (k + 1); if (term < 1e-16) break; }
    return [s * C, s * S];
  }
  // modified Lentz evaluation of erfc for a complex argument
  const pix2 = Math.PI * a * a, mul = (u: Cx, v: Cx): Cx => [u[0] * v[0] - u[1] * v[1], u[0] * v[1] + u[1] * v[0]], inv = (u: Cx): Cx => { const d = u[0] * u[0] + u[1] * u[1]; return [u[0] / d, -u[1] / d]; };
  let b: Cx = [1, -pix2], cc: Cx = [1e30, 0], d = inv(b), h = d, n = -1;
  for (let k = 2; k < 200; k++) { n += 2; const q = -n * (n + 1); b = [b[0] + 4, b[1]]; d = inv([q * d[0] + b[0], q * d[1] + b[1]]); const ic = inv(cc); cc = [b[0] + q * ic[0], b[1] + q * ic[1]]; const del = mul(cc, d); h = mul(h, del); if (Math.abs(del[0] - 1) + Math.abs(del[1]) < 1e-12) break; }
  h = mul([a, -a], h); const e = mul([Math.cos(0.5 * pix2), Math.sin(0.5 * pix2)], h), r = mul([0.5, 0.5], [1 - e[0], -e[1]]);
  return [s * r[0], s * r[1]];
}
/** Amplitude at x behind one slit of width `a` centred at `x0`, distance z, wavelength l. The integral of |U|^2 over x is `a`. */
export function slitField(x: number, z: number, l: number, a: number, x0: number): Cx {
  const k = Math.sqrt(2 / (l * z)), p = fresnelCS(k * (x0 + a / 2 - x)), q = fresnelCS(k * (x0 - a / 2 - x)), c = p[0] - q[0], s = p[1] - q[1], h = 0.5; // 1 / sqrt(2i) = (1 - i) / 2
  return [h * (c + s), h * (s - c)];
}
export interface Slits { /** wavelength, nm */ nm: number; /** slit width, um */ a: number; /** distance between the centres, um */ d: number; /** screen distance, m */ L: number; open: 'both' | 'left' | 'right' }
/** Quantum duality relation for a pure detector state: V^2 + D^2 = 1. */
export const visibility = (D: number): number => Math.sqrt(Math.max(0, 1 - D * D));
/** Probability density per millimetre at x on the screen, normalised over the whole line. */
export function density(s: Slits, x: number, V = 1): number {
  const l = s.nm * 1e-6, z = s.L * 1000, a = s.a * 1e-3, d = s.d * 1e-3, A: Cx = s.open === 'right' ? [0, 0] : slitField(x, z, l, a, -d / 2), B: Cx = s.open === 'left' ? [0, 0] : slitField(x, z, l, a, d / 2);
  const p = A[0] * A[0] + A[1] * A[1] + B[0] * B[0] + B[1] * B[1] + 2 * V * (A[0] * B[0] + A[1] * B[1]); return p / (s.open === 'both' ? 2 * a : a);
}
/** Far-field formula: single-slit envelope times two-slit fringes. */
export function fraunhofer(s: Slits, x: number, V = 1): number {
  const lz = s.nm * 1e-6 * s.L * 1000, a = s.a * 1e-3, b = (Math.PI * a * x) / lz, env = (a / lz) * (Math.abs(b) < 1e-9 ? 1 : (Math.sin(b) / b) ** 2); return s.open === 'both' ? env * (1 + V * Math.cos((2 * Math.PI * s.d * 1e-3 * x) / lz)) : env;
}
/** Distance between neighbouring bright fringes, mm. */
export const fringe = (s: Slits): number => (s.nm * 1e-6 * s.L * 1000) / (s.d * 1e-3);

/** Draws random positions from any density given on a regular grid (inverse of the cumulative sum, linear inside a cell). */
export class Sampler {
  readonly cdf: Float64Array; readonly total: number;
  constructor(readonly from: number, readonly to: number, f: (x: number) => number, readonly n = 1200) {
    const h = (to - from) / n; this.cdf = new Float64Array(n + 1); for (let i = 0; i < n; i++) this.cdf[i + 1] = this.cdf[i] + Math.max(0, f(from + (i + 0.5) * h)) * h; this.total = this.cdf[n];
  }
  draw(u: number): number { const t = u * this.total, c = this.cdf; let lo = 0, hi = this.n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= t) lo = m; else hi = m; } const w = c[lo + 1] - c[lo]; return this.from + ((lo + (w > 0 ? (t - c[lo]) / w : 0.5)) * (this.to - this.from)) / this.n; }
}
/** Random whole number of events when `mean` are expected. */
export function poisson(mean: number, rnd: () => number = Math.random): number {
  if (mean > 40) { const g = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()); return Math.max(0, Math.round(mean + Math.sqrt(mean) * g)); }
  const e = Math.exp(-mean); let k = 0, p = rnd(); while (p > e) { k++; p *= rnd(); } return k;
}
