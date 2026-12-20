/**
 * Scalar diffraction behind a flat mask. The Fresnel integral is evaluated with the chirp-z
 * (Bluestein) method, so the picture can have any scale, from the shadow right behind the
 * mask to the far field. Lengths in millimetres.
 */
export type Shape = 'slit' | 'double' | 'grating' | 'circle' | 'square' | 'hex' | 'disc' | 'random';
export interface Mask { data: Float32Array; n: number; size: number; feature: number; near: number; far: number }

/** In-place radix-2 FFT of interleaved re, im arrays. Forward: exp(-i...). */
export class FFT {
  private cos: Float64Array; private sin: Float64Array; private rev: Uint32Array;
  constructor(readonly n: number) { this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / n); this.sin[i] = Math.sin((2 * Math.PI * i) / n); } const b = Math.log2(n); this.rev = new Uint32Array(n); for (let i = 0; i < n; i++) { let r = 0; for (let k = 0; k < b; k++) if (i & (1 << k)) r |= 1 << (b - 1 - k); this.rev[i] = r; } }
  run(re: Float64Array, im: Float64Array): void {
    const { n, cos, sin, rev } = this; for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { const a = re[i], b = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = a; im[j] = b; } }
    for (let s = 2; s <= n; s *= 2) { const h = s / 2, st = n / s; for (let i = 0; i < n; i += s) for (let k = 0, t = 0; k < h; k++, t += st) { const a = i + k, b = a + h, c = cos[t], d = -sin[t], x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
  }
}
/** Deterministic random numbers, so the random mask stays the same. */
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let q = Math.imul(s ^ (s >>> 15), 1 | s); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };

/** Transparency of the mask on an n x n grid. `a` is the width of one opening, `gap` the distance between neighbours. */
export function makeMask(shape: Shape, a: number, gap: number, n: number): Mask {
  const g = Math.max(gap, a * 1.15), LINES = 9; let size = a, f: (x: number, y: number) => number; const box = (x: number, w: number) => (Math.abs(x) <= w / 2 ? 1 : 0);
  switch (shape) {
    case 'slit': size = a * 4; f = (x, y) => box(x, a) * box(y, a * 4); break;
    case 'double': size = Math.max(g + a, a * 4); f = (x, y) => (box(x - g / 2, a) + box(x + g / 2, a)) * box(y, a * 2); break;
    case 'grating': size = (LINES - 1) * g + a; f = (x, y) => { const k = Math.round(x / g); return Math.abs(k) <= (LINES - 1) / 2 ? box(x - k * g, a) * box(y, a * 2) : 0; }; break;
    case 'square': f = (x, y) => box(x, a) * box(y, a); break;
    case 'hex': f = (x, y) => { const X = Math.abs(x), Y = Math.abs(y); return Math.max(X * 0.5 + Y * 0.8660254, X) <= a * 0.433 ? 1 : 0; }; break;
    case 'disc': size = a * 4.4; f = (x, y) => { const r = Math.hypot(x, y) / a; return r < 0.5 ? 0 : Math.min(1, Math.max(0, (2.15 - r) / 1.1)) ** 2; }; break;
    case 'random': { const q = rng(7), p: [number, number][] = []; size = a * 14; for (let k = 0; k < 4000 && p.length < 60; k++) { const x = (q() - 0.5) * 13 * a, y = (q() - 0.5) * 13 * a; if (Math.hypot(x, y) < 6.4 * a && p.every(([u, v]) => Math.hypot(u - x, v - y) > a * 1.1)) p.push([x, y]); } f = (x, y) => (p.some(([u, v]) => (u - x) ** 2 + (v - y) ** 2 <= (a * a) / 4) ? 1 : 0); break; }
    default: f = (x, y) => (x * x + y * y <= (a * a) / 4 ? 1 : 0);
  }
  size *= 1.03; const data = new Float32Array(n * n), S = 3, d = size / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) s += f((i - n / 2 + (u + 0.5) / S) * d, (j - n / 2 + (v + 0.5) / S) * d); data[j * n + i] = s / (S * S); }
  return { data, n, size, feature: a, near: shape === 'disc' ? 0.5 : 1.35, far: shape === 'disc' ? 1.2 : shape === 'random' ? 3.4 : shape === 'grating' || shape === 'double' ? 3.6 : 6 };
}
/** Fresnel number of the narrowest opening: far above 1 a shadow, far below 1 the far field. */
export const fresnelNumber = (a: number, zMetres: number, nm: number): number => (a * a) / 4 / (nm * 1e-6 * zMetres * 1000);
/** Side of the picture that shows the whole pattern. */
export const windowFor = (m: Mask, zMetres: number, nm: number): number => m.size * m.near + (m.far * nm * 1e-6 * zMetres * 1000) / m.feature;

/** Intensity on a `out` x `out` picture of side `win` at distance z (metres). The open mask has intensity 1. */
export function fresnel(m: Mask, zMetres: number, nm: number, win: number, out: number): Float32Array {
  const n = m.n, lz = nm * 1e-6 * zMetres * 1000, dx = m.size / n, dX = win / out, beta = (dx * dX) / lz; let L = 1; while (L < n + out) L *= 2; const F = new FFT(L), kr = new Float64Array(L), ki = new Float64Array(L), pr = new Float64Array(n), pi = new Float64Array(n), c0 = (n - 1) / 2, c1 = (out - 1) / 2;
  for (let i = 0; i < n; i++) { const u = i - c0, p = Math.PI * ((u * dx * u * dx) / lz - beta * u * u); pr[i] = Math.cos(p); pi[i] = Math.sin(p); }
  for (let k = -(n - 1); k < out; k++) { const u = k + c0 - c1, p = Math.PI * beta * u * u, j = (k + L) % L; kr[j] = Math.cos(p); ki[j] = Math.sin(p); } F.run(kr, ki);
  const re = new Float64Array(L), im = new Float64Array(L), midR = new Float32Array(n * out), midI = new Float32Array(n * out), res = new Float32Array(out * out), scale = dx / Math.sqrt(lz) / L;
  const conv = () => { F.run(re, im); for (let i = 0; i < L; i++) { const a = re[i] * kr[i] - im[i] * ki[i], b = re[i] * ki[i] + im[i] * kr[i]; re[i] = a; im[i] = -b; } F.run(re, im); }; // the inverse transform comes out conjugated, which the intensity does not mind
  for (let j = 0; j < n; j++) { let any = false; re.fill(0); im.fill(0); for (let i = 0; i < n; i++) { const v = m.data[j * n + i]; if (v) { any = true; re[i] = v * pr[i]; im[i] = v * pi[i]; } } if (!any) continue; conv(); for (let i = 0; i < out; i++) { midR[i * n + j] = re[i] * scale; midI[i * n + j] = -im[i] * scale; } }
  for (let i = 0; i < out; i++) { re.fill(0); im.fill(0); for (let j = 0; j < n; j++) { const a = midR[i * n + j], b = midI[i * n + j]; re[j] = a * pr[j] - b * pi[j]; im[j] = a * pi[j] + b * pr[j]; } conv(); for (let j = 0; j < out; j++) res[j * out + i] = (re[j] * re[j] + im[j] * im[j]) * scale * scale; }
  return res;
}
/** Far field of a single slit and of a round hole, relative to the centre. */
export const slitFar = (a: number, x: number, zMetres: number, nm: number): number => { const b = (Math.PI * a * x) / (nm * 1e-6 * zMetres * 1000); return Math.abs(b) < 1e-9 ? 1 : (Math.sin(b) / b) ** 2; };
/** Number to 16-bit float. */
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function toHalf(v: number): number { f32[0] = v; const x = u32[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 0xff) - 112, m = x & 0x7fffff; if (e <= 0) return s; if (e >= 31) return s | 0x7bff; return s | (e << 10) | (m >> 13); }
