/**
 * An electron in one dimension. Energies in electronvolts, lengths in nanometres, time in femtoseconds.
 * Time-dependent Schroedinger equation by the split-step Fourier method, exact transmission of rectangular barriers.
 */
import { FFT } from './diffraction';

export const HBAR = 0.6582119569, K2M = 0.0380998212; // eV fs; hbar^2 / 2m in eV nm^2
export const waveNumber = (E: number): number => Math.sqrt(Math.max(0, E) / K2M);
/** Classical speed, nm/fs. */
export const speed = (E: number): number => (2 * K2M * waveNumber(E)) / HBAR;

/** Exact probability of passing a rectangular barrier (V > 0) or well (V < 0) of width `a`. */
export function transmission(E: number, V: number, a: number): number {
  if (E <= 0) return 0; if (Math.abs(V) < 1e-9 || a < 1e-9) return 1; const u = E - V;
  if (Math.abs(u) < 1e-7) return 1 / (1 + (E * a * a) / (4 * K2M));
  const q = Math.sqrt(Math.abs(u) / K2M) * a, s = u > 0 ? Math.sin(q) : Math.sinh(Math.min(q, 300)); return 1 / (1 + (V * V * s * s) / (4 * E * Math.abs(u)));
}
/** Any sequence of steps [V, width], by matching the wave at each wall (transfer matrices). */
export function transmissionStack(E: number, layers: [number, number][]): number {
  if (E <= 0) return 0; type C = [number, number]; const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], div = (a: C, b: C): C => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; }, wave = (V: number): C => { const u = (E - V) / K2M; return u >= 0 ? [Math.sqrt(u) + 1e-12, 0] : [0, Math.sqrt(-u)]; }, ex = (z: C): C => { const m = Math.exp(Math.min(300, z[0])); return [m * Math.cos(z[1]), m * Math.sin(z[1])]; };
  const k0 = wave(0); let A: C = [1, 0], B: C = [0, 0], k = k0; // start behind the stack with an outgoing wave and walk back to the front
  const join = (next: C) => { const r = div(k, next), p: C = [(1 + r[0]) / 2, r[1] / 2], m: C = [(1 - r[0]) / 2, -r[1] / 2], a = mul(p, A), b = mul(m, B), c = mul(m, A), d = mul(p, B); A = [a[0] + b[0], a[1] + b[1]]; B = [c[0] + d[0], c[1] + d[1]]; k = next; };
  for (let i = layers.length - 1; i >= 0; i--) { join(wave(layers[i][0])); const ph: C = [-k[1] * layers[i][1], k[0] * layers[i][1]]; A = mul(A, ex([-ph[0], -ph[1]])); B = mul(B, ex(ph)); } join(k0);
  return 1 / (A[0] * A[0] + A[1] * A[1]);
}
/** Mean of T over the energies contained in a Gaussian packet of width `sigma` (standard deviation of |psi|^2 in x). */
export function packetTransmission(E0: number, sigma: number, T: (E: number) => number): number {
  const k0 = waveNumber(E0), sk = 1 / (2 * sigma); let s = 0, w = 0; for (let i = -1500; i <= 1500; i++) { const u = (i / 1500) * 4.5, k = k0 + u * sk; if (k <= 0) continue; const g = Math.exp(-0.5 * u * u); w += g; s += g * T(K2M * k * k); } return w ? s / w : 0;
}

export class Wave1D {
  readonly re: Float64Array; readonly im: Float64Array; readonly V: Float64Array; readonly dx: number; time = 0;
  /** Probability swallowed by the soft ends of the box. */
  lostLeft = 0; lostRight = 0;
  private fft: FFT; private kr: Float64Array; private ki: Float64Array; private vr: Float64Array; private vi: Float64Array; private mask: Float64Array; private dt = 0;
  constructor(readonly n: number, readonly length: number, edge = 0.06) {
    this.re = new Float64Array(n); this.im = new Float64Array(n); this.V = new Float64Array(n); this.dx = length / n; this.fft = new FFT(n); this.kr = new Float64Array(n); this.ki = new Float64Array(n); this.vr = new Float64Array(n); this.vi = new Float64Array(n); this.mask = new Float64Array(n).fill(1);
    const m = Math.round(n * edge); for (let i = 0; i < m; i++) { const u = 1 - i / m; this.mask[i] = this.mask[n - 1 - i] = 1 - 0.045 * u * u; }
  }
  x(i: number): number { return (i + 0.5) * this.dx - this.length / 2; }
  /** Barriers as [centre, width, height]; cells cut by a wall get their share. */
  setBarriers(list: [number, number, number][]): void { for (let i = 0; i < this.n; i++) { const x = this.x(i); let v = 0; for (const [c, w, h] of list) v += h * Math.max(0, Math.min(x + this.dx / 2, c + w / 2) - Math.max(x - this.dx / 2, c - w / 2)) / this.dx; this.V[i] = v; } this.dt = 0; }
  packet(x0: number, sigma: number, E: number): void { const k = waveNumber(E); let s = 0; for (let i = 0; i < this.n; i++) { const u = this.x(i) - x0, g = Math.exp((-u * u) / (4 * sigma * sigma)); this.re[i] = g * Math.cos(k * u); this.im[i] = g * Math.sin(k * u); s += g * g * this.dx; } const q = 1 / Math.sqrt(s); for (let i = 0; i < this.n; i++) { this.re[i] *= q; this.im[i] *= q; } this.time = 0; this.lostLeft = this.lostRight = 0; }
  private prepare(dt: number): void {
    this.dt = dt; const { n } = this; for (let j = 0; j < n; j++) { const k = (2 * Math.PI * (j < n / 2 ? j : j - n)) / this.length, p = (-K2M * k * k * dt) / HBAR; this.kr[j] = Math.cos(p) / n; this.ki[j] = Math.sin(p) / n; const q = (-this.V[j] * dt) / (2 * HBAR); this.vr[j] = Math.cos(q); this.vi[j] = Math.sin(q); }
  }
  step(dt: number, absorb = true): void {
    if (dt !== this.dt) this.prepare(dt); const { re, im, vr, vi, kr, ki, n, fft, mask, dx } = this;
    const half = () => { for (let i = 0; i < n; i++) { const a = re[i], b = im[i]; re[i] = a * vr[i] - b * vi[i]; im[i] = a * vi[i] + b * vr[i]; } };
    half(); fft.run(re, im); for (let i = 0; i < n; i++) { const a = re[i], b = im[i]; re[i] = a * kr[i] - b * ki[i]; im[i] = -(a * ki[i] + b * kr[i]); } fft.run(re, im); for (let i = 0; i < n; i++) im[i] = -im[i]; half(); this.time += dt;
    if (absorb) for (let i = 0; i < n; i++) { const m = mask[i]; if (m === 1) continue; const p = (re[i] * re[i] + im[i] * im[i]) * dx * (1 - m * m); if (i < n / 2) this.lostLeft += p; else this.lostRight += p; re[i] *= m; im[i] *= m; }
  }
  probability(from: number, to: number): number { let s = 0; for (let i = 0; i < this.n; i++) { const x = this.x(i); if (x >= from && x < to) s += this.re[i] ** 2 + this.im[i] ** 2; } return s * this.dx; }
}

/** One bound state. Outside a finite well it falls off as `edge`·e^(−q·(|x| − w/2)) on the right and `parity`·`edge`·… on the left; hard walls have q = Infinity and edge 0. */
export interface Level { n: number; E: number; psi: (x: number) => number; q: number; edge: number; parity: 1 | -1 }
/** Bound states of an electron in a box of width `w` centred at 0. Depth in eV above the floor, Infinity for hard walls. */
export function wellLevels(w: number, depth: number, max = 12): Level[] {
  const out: Level[] = []; if (!Number.isFinite(depth)) { for (let n = 1; n <= max; n++) { const k = (n * Math.PI) / w, a = Math.sqrt(2 / w); out.push({ n, E: K2M * k * k, psi: (x) => (Math.abs(x) >= w / 2 ? 0 : a * Math.sin(k * (x + w / 2))), q: Infinity, edge: 0, parity: n % 2 ? 1 : -1 }); } return out; }
  const z0 = (w / 2) * Math.sqrt(depth / K2M); // z tan z or -z cot z = sqrt(z0^2 - z^2)
  for (let n = 1; n <= max; n++) {
    const lo0 = ((n - 1) * Math.PI) / 2; if (lo0 >= z0) break; const even = n % 2 === 1, f = (z: number) => { const q = Math.sqrt(Math.max(0, z0 * z0 - z * z)); return even ? z * Math.sin(z) - q * Math.cos(z) : z * Math.cos(z) + q * Math.sin(z); };
    let a = lo0 + 1e-10, b = Math.min(z0, (n * Math.PI) / 2); const fa = f(a); for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (f(m) * fa > 0) a = m; else b = m; } const z = (a + b) / 2, k = (2 * z) / w, q = Math.sqrt(Math.max(1e-12, depth / K2M - k * k)), edge = even ? Math.cos(z) : Math.sin(z), norm = 1 / Math.sqrt(w / 2 + 1 / q); // exact for both parities
    const sg = even ? (n % 4 === 1 ? 1 : -1) : n % 4 === 2 ? -1 : 1; // same signs as in the hard box
    out.push({ n, E: K2M * k * k, psi: (x) => { const s = even ? 1 : Math.sign(x), r = Math.abs(x); return sg * norm * (r <= w / 2 ? (even ? Math.cos(k * x) : Math.sin(k * x)) : s * edge * Math.exp(-q * (r - w / 2))); }, q, edge: sg * norm * edge, parity: even ? 1 : -1 });
  }
  return out;
}

/**
 * A state Σ c_n φ_n built of the levels of one well (amplitudes re + i·im), w the width of the well.
 * Outside the walls every level is a plain exponential, so what lies there is known in closed form however far the tails reach:
 * close to the top of a shallow well a level can spread over tens of nanometres.
 */
export class WellState {
  constructor(readonly levels: Level[], readonly re: ArrayLike<number>, readonly im: ArrayLike<number>, readonly w: number) {}
  /** Complex amplitude of the tail of level n on one side, side = −1 left, +1 right. */
  private tail(n: number, side: number): [number, number] { const l = this.levels[n], k = l.edge * (side > 0 ? 1 : l.parity); return [this.re[n] * k, this.im[n] * k]; }
  /** Probability between u0 and u1 beyond the wall on one side (u counted from the wall outwards, u1 may be Infinity). */
  outside(side: number, u0 = 0, u1 = Infinity): number {
    let s = 0; const L = this.levels, n = L.length; for (let i = 0; i < n; i++) { if (!Number.isFinite(L[i].q)) continue; const [a, b] = this.tail(i, side); if (!a && !b) continue; for (let j = 0; j < n; j++) { if (!Number.isFinite(L[j].q)) continue; const [c, d] = this.tail(j, side), Q = L[i].q + L[j].q; s += (a * c + b * d) * (Math.exp(-Q * u0) - (Number.isFinite(u1) ? Math.exp(-Q * u1) : 0)) / Q; } } return Math.max(0, s);
  }
  /** Probability farther than r from the centre, left and right. */
  beyond(r: number): [number, number] { const u = Math.max(0, r - this.w / 2); return [this.outside(-1, u), this.outside(1, u)]; }
  density(x: number): number { let a = 0, b = 0; for (let n = 0; n < this.levels.length; n++) { const p = this.levels[n].psi(x); a += this.re[n] * p; b += this.im[n] * p; } return a * a + b * b; }
  /**
   * Where the electron is found: drawn from the whole |ψ|², the tails included. The inside is summed on `cells` cells, the outside in closed form;
   * the three shares are normalised together, so small errors of either never leave probability unaccounted for.
   */
  sample(rnd: () => number = Math.random, cells = 512): number {
    const h = this.w / 2, d = this.w / cells, cum = new Float64Array(cells); let inside = 0; for (let i = 0; i < cells; i++) { inside += this.density(-h + (i + 0.5) * d) * d; cum[i] = inside; }
    const left = this.outside(-1), right = this.outside(1), total = inside + left + right; if (!(total > 0)) return 0; let u = rnd() * total;
    if (u < inside) { let lo = 0, hi = cells - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] > u) hi = m; else lo = m + 1; } return -h + (lo + rnd()) * d; }
    u -= inside; const side = u < left ? -1 : 1; if (side > 0) u -= left; const mass = side > 0 ? right : left, target = Math.min(u, mass * (1 - 1e-12));
    let a = 0, b = 1 / Math.max(1e-9, Math.min(...this.levels.map((l) => l.q))); for (let i = 0; i < 80 && this.outside(side, 0, b) < target; i++) b *= 2;
    for (let i = 0; i < 64; i++) { const m = (a + b) / 2; if (this.outside(side, 0, m) < target) a = m; else b = m; } return side * (h + (a + b) / 2);
  }
}
