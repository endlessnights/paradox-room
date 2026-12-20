/** Three silhouettes, one body: the visual hull as a scalar field, its surface and the check that it really casts the wanted shadows. Pure maths. */
export type Sdf = (x: number, y: number) => number;
const seg = (x: number, y: number, a: number[], b: number[]) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); };
/** Pen strokes of half width `w`; corners are cut square by the frame of the picture. */
const pen = (w: number, ...lines: number[][]): Sdf => (x, y) => { let d = 9; for (const l of lines) for (let i = 0; i + 3 < l.length; i += 2) d = Math.min(d, seg(x, y, [l[i], l[i + 1]], [l[i + 2], l[i + 3]])); return Math.max(d - w, Math.abs(y) - 0.94, Math.abs(x) - 0.94); };
const poly = (...p: number[]): Sdf => (x, y) => { let d = 9, s = 1; const n = p.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const a = [p[2 * i], p[2 * i + 1]], b = [p[2 * j], p[2 * j + 1]]; d = Math.min(d, seg(x, y, a, b)); if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) s = -s; } return s * d; };
const disc = (cx: number, cy: number, rx: number, ry = rx): Sdf => (x, y) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
const join = (...f: Sdf[]): Sdf => (x, y) => { let d = 9; for (const q of f) d = Math.min(d, q(x, y)); return d; };
const less = (f: Sdf, ...g: Sdf[]): Sdf => (x, y) => { let d = f(x, y); for (const q of g) d = Math.max(d, -q(x, y)); return d; };
const arc = (cx: number, cy: number, rx: number, ry: number, a: number, b: number, n = 20): number[] => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]; }).flat();
const H = Math.PI / 2;

export const PICTURES: Record<string, Sdf> = {
  M: pen(0.2, [-0.74, -1.1, -0.74, 0.78, 0, -0.2, 0.74, 0.78, 0.74, -1.1]),
  I: pen(0.2, [-0.7, 1.1, -0.7, -0.74, 0.7, 0.74, 0.7, -1.1]),
  R: pen(0.2, [-0.62, -1.1, -0.62, 0.74, 0.1, 0.74, ...arc(0.1, 0.25, 0.55, 0.49, H, -H), -0.62, -0.24]),
  square: (x, y) => Math.max(Math.abs(x), Math.abs(y)) - 0.8, circle: disc(0, 0, 0.8), triangle: poly(-0.8, -0.8, 0.8, -0.8, 0, 0.8),
  cat: join(disc(0, -0.2, 0.72, 0.62), poly(-0.7, -0.15, -0.66, 0.88, -0.06, 0.3), poly(0.7, -0.15, 0.66, 0.88, 0.06, 0.3)),
  fish: join(disc(-0.18, 0, 0.7, 0.46), poly(0.3, 0, 0.88, 0.56, 0.72, 0, 0.88, -0.56), poly(-0.35, 0.35, 0.2, 0.78, 0.2, 0.3), poly(-0.2, -0.35, 0.15, -0.78, 0.2, -0.3)),
  duck: join(disc(0.08, -0.36, 0.7, 0.44), disc(-0.36, 0.42, 0.32), poly(-0.6, 0.5, -0.93, 0.34, -0.55, 0.24), poly(-0.6, 0.35, -0.12, 0.3, 0.1, -0.2, -0.6, -0.3), poly(0.5, -0.3, 0.92, 0.2, 0.74, -0.4)),
  heart: join(disc(-0.38, 0.3, 0.43), disc(0.38, 0.3, 0.43), poly(-0.76, 0.1, 0, -0.84, 0.76, 0.1, 0, 0.45)),
  star: poly(...Array.from({ length: 10 }, (_, i) => { const a = H + (i * Math.PI) / 5, r = i % 2 ? 0.44 : 0.92; return [Math.cos(a) * r, Math.sin(a) * r]; }).flat()),
  house: less(join(poly(-0.85, 0.12, 0, 0.88, 0.85, 0.12), (x, y) => Math.max(Math.abs(x) - 0.64, Math.abs(y + 0.38) - 0.52), poly(0.38, 0.4, 0.38, 0.85, 0.62, 0.85, 0.62, 0.2)), (x, y) => Math.max(Math.abs(x + 0.0) - 0.17, Math.abs(y + 0.62) - 0.3)),
  tree: join(poly(-0.5, 0.3, 0, 0.92, 0.5, 0.3), poly(-0.68, -0.2, 0, 0.6, 0.68, -0.2), poly(-0.86, -0.66, 0, 0.14, 0.86, -0.66), (x, y) => Math.max(Math.abs(x) - 0.17, Math.abs(y + 0.75) - 0.18)),
};
/** Front picture (x right, y up), side picture (-z right, y up), top picture (x right, -z up), quarter turns of the top picture. */
export interface Trio { front: string; side: string; top: string; turn?: number }
export const SETS: Record<string, Trio> = { cork: { front: 'square', side: 'triangle', top: 'circle' }, zoo: { front: 'cat', side: 'fish', top: 'duck', turn: 3 }, home: { front: 'star', side: 'fish', top: 'house' }, love: { front: 'heart', side: 'duck', top: 'tree' }, mir: { front: 'R', side: 'M', top: 'I', turn: 1 } };
const spin = (f: Sdf, n: number): Sdf => { for (let i = 0; i < n % 4; i++) { const g = f; f = (x, y) => g(y, -x); } return f; };
const smax = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
export const pictures = (t: Trio): [Sdf, Sdf, Sdf] => [PICTURES[t.front], PICTURES[t.side], spin(PICTURES[t.top], t.turn ?? 0)];

export interface Hull { n: number; field: Float32Array; parts: number; cover: [number, number, number] }
/** Field on an n^3 grid over -1..1, without loose pieces; `cover` is the share of each picture that the body really fills. */
export function hull(t: Trio, n: number): Hull {
  const [F, S, T] = pictures(t), at = (i: number) => (i / (n - 1)) * 2 - 1, A = new Float32Array(n * n), B = new Float32Array(n * n), C = new Float32Array(n * n), f = new Float32Array(n * n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { A[j * n + i] = F(at(i), at(j)); B[j * n + i] = S(-at(i), at(j)); C[j * n + i] = T(at(i), -at(j)); } // B[y, z], C[z, x]
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f[(z * n + y) * n + x] = smax(smax(A[y * n + x], B[y * n + z], 0.02), C[z * n + x], 0.02);
  // keep the pieces that hang together with the largest one
  const id = new Int32Array(f.length), size: number[] = [0], stack: number[] = []; for (let s = 0; s < f.length; s++) { if (f[s] >= 0 || id[s]) continue; const c = size.length; size.push(0); stack.push(s); id[s] = c; while (stack.length) { const q = stack.pop()!; size[c]++; const x = q % n, y = Math.floor(q / n) % n, z = Math.floor(q / n / n); for (const [ok, r] of [[x > 0, q - 1], [x < n - 1, q + 1], [y > 0, q - n], [y < n - 1, q + n], [z > 0, q - n * n], [z < n - 1, q + n * n]] as [boolean, number][]) if (ok && f[r] < 0 && !id[r]) { id[r] = c; stack.push(r); } } }
  const big = size.indexOf(Math.max(...size)); for (let i = 0; i < f.length; i++) if (id[i] && id[i] !== big) f[i] = 0.02;
  const hit = [new Uint8Array(n * n), new Uint8Array(n * n), new Uint8Array(n * n)]; for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (f[(z * n + y) * n + x] < 0) { hit[0][y * n + x] = 1; hit[1][y * n + z] = 1; hit[2][z * n + x] = 1; }
  const cover = [A, B, C].map((P, k) => { let a = 0, b = 0; for (let i = 0; i < P.length; i++) if (P[i] < -0.03) { a++; b += hit[k][i]; } return b / a; }) as [number, number, number]; return { n, field: f, parts: size.filter((s) => s > 8).length, cover };
}
/** Naive surface nets: one vertex per crossed cell, normals from the field. */
export function surfaceNets(f: Float32Array, n: number, smooth = 2): { pos: Float32Array; nor: Float32Array; idx: Uint32Array } {
  const cell = new Int32Array(n * n * n).fill(-1), P: number[] = [], I: number[] = [], k = (x: number, y: number, z: number) => (z * n + y) * n + x, v = new Float64Array(8);
  for (let z = 0; z < n - 1; z++) for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    let m = 0; for (let c = 0; c < 8; c++) { v[c] = f[k(x + (c & 1), y + ((c >> 1) & 1), z + (c >> 2))]; if (v[c] < 0) m |= 1 << c; } if (m === 0 || m === 255) continue; let sx = 0, sy = 0, sz = 0, q = 0;
    for (let a = 0; a < 8; a++) for (const b of [a | 1, a | 2, a | 4]) if (b !== a && v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]), d = a ^ b; sx += (a & 1) + (d === 1 ? t : 0); sy += ((a >> 1) & 1) + (d === 2 ? t : 0); sz += (a >> 2) + (d === 4 ? t : 0); q++; } cell[k(x, y, z)] = P.length / 3; P.push(x + sx / q, y + sy / q, z + sz / q);
  }
  for (let z = 1; z < n - 1; z++) for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const a = f[k(x, y, z)] < 0; for (const [on, c] of [[f[k(x + 1, y, z)] < 0, [k(x, y - 1, z - 1), k(x, y, z - 1), k(x, y, z), k(x, y - 1, z)]], [f[k(x, y + 1, z)] < 0, [k(x - 1, y, z - 1), k(x - 1, y, z), k(x, y, z), k(x, y, z - 1)]], [f[k(x, y, z + 1)] < 0, [k(x - 1, y - 1, z), k(x, y - 1, z), k(x, y, z), k(x - 1, y, z)]]] as [boolean, number[]][]) { if (on === a) continue; const [p, q, r, s] = c.map((i) => cell[i]); if (a) I.push(p, q, r, p, r, s); else I.push(p, r, q, p, s, r); }
  }
  const m = P.length / 3; let pos = Float32Array.from(P); for (let it = 0; it < smooth; it++) { const sum = new Float32Array(m * 3), cnt = new Uint16Array(m); for (let i = 0; i < I.length; i += 3) for (let a = 0; a < 3; a++) { const p = I[i + a], q = I[i + ((a + 1) % 3)]; for (const [u, w] of [[p, q], [q, p]]) { cnt[u]++; for (let c = 0; c < 3; c++) sum[u * 3 + c] += pos[w * 3 + c]; } } const out = new Float32Array(m * 3); for (let i = 0; i < m; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = pos[i * 3 + c] * 0.5 + (sum[i * 3 + c] / (cnt[i] || 1)) * 0.5; pos = out; }
  const nor = new Float32Array(m * 3); for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; for (const q of [a, b, c]) { nor[q] += x; nor[q + 1] += y; nor[q + 2] += z; } }
  for (let i = 0; i < m; i++) { const l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1; for (let c = 0; c < 3; c++) { nor[i * 3 + c] /= l; pos[i * 3 + c] = (pos[i * 3 + c] / (n - 1)) * 2 - 1; } } return { pos, nor, idx: Uint32Array.from(I) };
}
