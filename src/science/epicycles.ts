/** Fourier series of closed outlines, the fast Fourier transform and a contour tracer. Pure maths. */
export type P2 = [number, number];
/** In place radix-2 transform, length must be a power of two. Sign −1 forward, +1 back (not normalised). */
export function fft(re: Float64Array, im: Float64Array, sign = -1): void {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const a = (sign * 2 * Math.PI) / len, h = len >> 1; for (let k = 0; k < h; k++) { const c = Math.cos(a * k), s = Math.sin(a * k); for (let i = k; i < n; i += len) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } }
}
/** Two-dimensional transform of an n by n field, row by row and column by column. */
export function fft2(re: Float64Array, im: Float64Array, n: number): void {
  const a = new Float64Array(n), b = new Float64Array(n);
  for (let j = 0; j < n; j++) fft(re.subarray(j * n, (j + 1) * n), im.subarray(j * n, (j + 1) * n));
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { a[j] = re[j * n + i]; b[j] = im[j * n + i]; } fft(a, b); for (let j = 0; j < n; j++) { re[j * n + i] = a[j]; im[j * n + i] = b[j]; } }
}
/** n points at equal steps along a closed polyline. */
export function resample(p: P2[], n: number): P2[] {
  const m = p.length, L = [0]; for (let i = 0; i < m; i++) { const a = p[i], b = p[(i + 1) % m]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const out: P2[] = [], T = L[m] || 1; let k = 0; for (let i = 0; i < n; i++) { const s = (i / n) * T; while (k < m - 1 && L[k + 1] <= s) k++; const a = p[k], b = p[(k + 1) % m], f = (s - L[k]) / (L[k + 1] - L[k] || 1); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } return out;
}
/** One rotating arm: `k` turns per lap, length and starting angle. */
export interface Arm { k: number; r: number; a: number }
/** Arms that draw the outline, the constant term first, then by length. */
export function arms(p: P2[], n = 512): Arm[] {
  const q = resample(p, n), re = Float64Array.from(q, (v) => v[0]), im = Float64Array.from(q, (v) => v[1]); fft(re, im);
  const out: Arm[] = []; for (let i = 0; i < n; i++) out.push({ k: i <= n / 2 ? i : i - n, r: Math.hypot(re[i], im[i]) / n, a: Math.atan2(im[i], re[i]) });
  const [c, ...rest] = out; rest.sort((x, y) => y.r - x.r); return [c, ...rest];
}
/** Pen position with the constant term and the first `n` arms, t in 0..1. */
export function pen(a: Arm[], n: number, t: number): P2 { let x = 0, y = 0; for (let i = 0; i <= n && i < a.length; i++) { const w = a[i].a + a[i].k * 2 * Math.PI * t; x += a[i].r * Math.cos(w); y += a[i].r * Math.sin(w); } return [x, y]; }
/** Share of the energy of the curve (without the constant term) that the first n arms carry. */
export function captured(a: Arm[], n: number): number { let s = 0, t = 0; for (let i = 1; i < a.length; i++) { const e = a[i].r ** 2; t += e; if (i <= n) s += e; } return t ? s / t : 1; }
/** Longest closed outline of {f < 0} on an n by n grid over -1..1 (marching squares). */
export function contour(f: (x: number, y: number) => number, n = 160): P2[] {
  const at = (i: number) => (i / (n - 1)) * 2 - 1, v = new Float64Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = i && j && i < n - 1 && j < n - 1 ? f(at(i), at(j)) || 1e-9 : 1;
  const next = new Map<number, number>(), pos = new Map<number, P2>(), key = (i: number, j: number, d: number) => (j * n + i) * 2 + d; // d 0 = edge to the right, 1 = edge upwards
  const cut = (i: number, j: number, d: number) => { const k = key(i, j, d); if (!pos.has(k)) { const a = v[j * n + i], b = d ? v[(j + 1) * n + i] : v[j * n + i + 1], t = a / (a - b); pos.set(k, d ? [at(i), at(j + t)] : [at(i + t), at(j)]); } return k; };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const c = (v[j * n + i] < 0 ? 1 : 0) | (v[j * n + i + 1] < 0 ? 2 : 0) | (v[(j + 1) * n + i + 1] < 0 ? 4 : 0) | (v[(j + 1) * n + i] < 0 ? 8 : 0); if (!c || c === 15) continue;
    const E = [() => cut(i, j, 0), () => cut(i + 1, j, 1), () => cut(i, j + 1, 0), () => cut(i, j, 1)], T: Record<number, number[]> = { 1: [0, 3], 2: [1, 0], 3: [1, 3], 4: [2, 1], 5: [0, 3, 2, 1], 6: [2, 0], 7: [2, 3], 8: [3, 2], 9: [0, 2], 10: [1, 0, 3, 2], 11: [1, 2], 12: [3, 1], 13: [0, 1], 14: [3, 0] }, s = T[c]; for (let q = 0; q < s.length; q += 2) next.set(E[s[q]](), E[s[q + 1]]());
  }
  let best: P2[] = [], len = 0; while (next.size) { const s = next.keys().next().value as number, loop: P2[] = []; let k: number | undefined = s; while (k !== undefined && next.has(k)) { loop.push(pos.get(k)!); const m: number = next.get(k)!; next.delete(k); k = m; } let l = 0; loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length]; l += Math.hypot(p[0] - q[0], p[1] - q[1]); }); if (l > len) { len = l; best = loop; } }
  return best;
}
