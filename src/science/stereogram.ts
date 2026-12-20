/**
 * Single image random dot stereograms after Thimbleby, Inglis and Witten (1994), with hidden surface removal,
 * and the small software renderer that supplies their depth maps. Pure maths.
 */
export interface Mesh3 { v: number[]; i: number[] }
type P = [number, number, number];
type PR = [number, number, number, number];
const TAU = Math.PI * 2;

// ---- models -----------------------------------------------------------------
/** Tapering tube through points [x, y, z, r] with round ends. */
export function tube(m: Mesh3, pts: PR[], o: { closed?: boolean; sides?: number; step?: number } = {}): void {
  const n = pts.length, sides = o.sides ?? 12, sub = o.step ?? 6, ring: { c: P; r: number }[] = [], seg = o.closed ? n : n - 1, at = (i: number): PR => (o.closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  for (let s = 0; s < seg; s++) for (let k = 0; k < sub; k++) { const t = k / sub, [a, b, c, d] = [at(s - 1), at(s), at(s + 1), at(s + 2)], f = (j: number) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); ring.push({ c: [f(0), f(1), f(2)], r: Math.max(0.002, b[3] + (c[3] - b[3]) * t) }); }
  if (!o.closed) { const e = pts[n - 1]; ring.push({ c: [e[0], e[1], e[2]], r: e[3] }); }
  const base = m.v.length / 3, L = ring.length; let N: P = [0, 0, 0];
  for (let j = 0; j < L; j++) {
    const a = ring[o.closed ? (j + L - 1) % L : Math.max(0, j - 1)].c, b = ring[o.closed ? (j + 1) % L : Math.min(L - 1, j + 1)].c, l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, T: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
    if (j === 0) N = Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const d = N[0] * T[0] + N[1] * T[1] + N[2] * T[2]; N = [N[0] - d * T[0], N[1] - d * T[1], N[2] - d * T[2]]; const q = Math.hypot(...N) || 1; N = [N[0] / q, N[1] / q, N[2] / q]; const B: P = [T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0]];
    for (let i = 0; i < sides; i++) { const u = (i / sides) * TAU, c = Math.cos(u) * ring[j].r, s = Math.sin(u) * ring[j].r, p = ring[j].c; m.v.push(p[0] + N[0] * c + B[0] * s, p[1] + N[1] * c + B[1] * s, p[2] + N[2] * c + B[2] * s); }
  }
  for (let j = 0; j < (o.closed ? L : L - 1); j++) for (let i = 0; i < sides; i++) { const a = base + j * sides + i, b = base + j * sides + ((i + 1) % sides), c = base + ((j + 1) % L) * sides + i, d = base + ((j + 1) % L) * sides + ((i + 1) % sides); m.i.push(a, b, d, a, d, c); }
  if (!o.closed) for (const e of [pts[0], pts[n - 1]]) ball(m, [e[0], e[1], e[2]], [e[3], e[3], e[3]], 10);
}
export function ball(m: Mesh3, c: P, r: P, n = 18): void {
  const b = m.v.length / 3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const a = (j / n) * Math.PI, t = (i / n) * TAU; m.v.push(c[0] + r[0] * Math.sin(a) * Math.cos(t), c[1] + r[1] * Math.cos(a), c[2] + r[2] * Math.sin(a) * Math.sin(t)); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = b + j * (n + 1) + i; m.i.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); }
}
const STROKES: Record<string, number[][]> = { '3': [[-0.5, 0.75, 0, 1, 0.5, 0.6, 0, 0.08, 0.55, -0.45, 0, -1, -0.55, -0.7]], D: [[-0.5, -1, -0.5, 1], [-0.5, 1, 0.2, 0.85, 0.58, 0, 0.2, -0.85, -0.5, -1]], '!': [[0, 1, 0, -0.3], [0, -0.95, 0, -0.96]] };
/** Models about 2 units high, centred at the origin. `t` only matters for shapes that change. */
export function model(kind: string, t = 0): Mesh3 {
  const m: Mesh3 = { v: [], i: [] };
  if (kind === 'knot') { const p: PR[] = []; for (let i = 0; i < 90; i++) { const a = (i / 90) * TAU, r = 0.66 + 0.27 * Math.cos(3 * a); p.push([r * Math.cos(2 * a), r * Math.sin(2 * a), 0.34 * Math.sin(3 * a), 0.145]); } tube(m, p, { closed: true, sides: 16, step: 2 }); }
  else if (kind === 'heart') { const n = 48; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const a = (j / n) * Math.PI, u = (i / n) * TAU, s = Math.sin(a) ** 0.8; m.v.push(0.0585 * 16 * Math.sin(u) ** 3 * s, 0.0585 * (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)) * s + 0.1, 0.46 * Math.cos(a)); if (i < n && j < n) { const k = j * (n + 1) + i; m.i.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1); } } }
  else if (kind === 'dino') {
    tube(m, [[-1.2, -0.42, 0, 0.012], [-0.85, -0.28, 0.05, 0.065], [-0.5, -0.1, 0, 0.17], [-0.1, 0.0, 0, 0.31], [0.28, 0.02, 0, 0.27], [0.5, 0.24, 0, 0.14], [0.62, 0.55, 0, 0.1], [0.76, 0.82, 0, 0.088], [0.92, 0.9, 0, 0.105], [1.12, 0.83, 0, 0.055]], { sides: 18, step: 8 });
    for (const [x, z, b] of [[-0.28, 0.17, 0.05], [-0.28, -0.17, -0.06], [0.3, 0.15, -0.05], [0.3, -0.15, 0.07]]) { tube(m, [[x, -0.12, z, 0.15], [x + b * 0.5, -0.45, z * 1.15, 0.1], [x + b, -0.8, z * 1.15, 0.085]]); ball(m, [x + b + 0.035, -0.84, z * 1.15], [0.125, 0.055, 0.1], 12); }
    for (let i = 0; i < 11; i++) { const u = i / 10, x = -0.72 + u * 1.22, y = u < 0.45 ? -0.08 + u * 0.86 : u < 0.8 ? 0.31 - (u - 0.45) * 0.1 : 0.28 + (u - 0.8) * 1.2, h = 0.1 + 0.15 * Math.sin(u * Math.PI); tube(m, [[x, y - 0.06, 0, 0.055], [x - 0.02, y + h, 0, 0.005]], { sides: 8, step: 3 }); }
  } else if (kind === 'tesseract') {
    const a = t * 0.5, c = Math.cos(a), s = Math.sin(a), V: P[] = []; for (let i = 0; i < 16; i++) { const q = [0, 1, 2, 3].map((k) => ((i >> k) & 1 ? 1 : -1)), x = q[0] * c - q[3] * s, w = q[0] * s + q[3] * c, k = 1.05 / (2.9 - w); V.push([x * k, q[1] * k, q[2] * k]); }
    for (let i = 0; i < 16; i++) for (let k = 0; k < 4; k++) { const j = i ^ (1 << k); if (j > i) tube(m, [[...V[i], 0.042], [...V[j], 0.042]] as PR[], { sides: 8, step: 1 }); } for (const p of V) ball(m, p, [0.07, 0.07, 0.07], 8);
  } else if (kind === 'text') [...'3D!'].forEach((ch, i) => { for (const l of STROKES[ch]) { const p: PR[] = [], q = (j: number): PR => [(i - 0.95) * 0.95 + l[2 * j] * 0.62, l[2 * j + 1] * 0.72, 0, 0.145]; for (let j = 0; j < l.length / 2; j++) p.push(q(j)); if (ch === 'D' && l.length === 4) for (let j = 1; j < 4; j++) p.splice(j, 0, [p[0][0], -0.72 + j * 0.36, 0, 0.145]); tube(m, p, { sides: 14 }); } });
  return m;
}

// ---- depth map --------------------------------------------------------------
/** Orthographic z-buffer, 0 = background plane, 1 = nearest. Turned by `yaw`, then tipped by `pitch`. `fill` is the share of the height that 2 units take. */
export function depthMap(m: Mesh3, w: number, h: number, yaw: number, pitch: number, fill = 0.84, out = new Float32Array(w * h)): Float32Array {
  out.fill(0); const n = m.v.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch), k = (h * fill) / 2.1;
  for (let i = 0; i < n; i++) { const x = m.v[3 * i] * c + m.v[3 * i + 2] * s, z = m.v[3 * i + 2] * c - m.v[3 * i] * s, y = m.v[3 * i + 1]; X[i] = w / 2 + x * k; Y[i] = h / 2 - (y * a - z * b) * k; Z[i] = 0.55 + (z * a + y * b) * 0.36; }
  for (let i = 0; i < m.i.length; i += 3) {
    const p = m.i[i], q = m.i[i + 1], r = m.i[i + 2], ax = X[p], ay = Y[p], bx = X[q] - ax, by = Y[q] - ay, cx = X[r] - ax, cy = Y[r] - ay, det = bx * cy - by * cx; if (Math.abs(det) < 1e-9) continue;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, Y[q], Y[r]) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(ay, Y[q], Y[r]) - 0.5)), x0 = Math.max(0, Math.ceil(Math.min(ax, X[q], X[r]) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(ax, X[q], X[r]) - 0.5)), zu = Z[q] - Z[p], zv = Z[r] - Z[p];
    for (let y = y0; y <= y1; y++) { const dy = y + 0.5 - ay; for (let x = x0; x <= x1; x++) { const dx = x + 0.5 - ax, u = (dx * cy - dy * cx) / det, v = (bx * dy - by * dx) / det; if (u < -1e-5 || v < -1e-5 || u + v > 1.00001) continue; const z = Z[p] + zu * u + zv * v, o = y * w + x; if (z > out[o]) out[o] = z > 1 ? 1 : z; } }
  }
  return out;
}

// ---- stereogram -------------------------------------------------------------
/** Distance in pixels between the two images of a point at depth z (0 far plane, 1 near plane), for eyes `E` pixels apart. */
export const separation = (z: number, E: number, mu: number): number => Math.round(((1 - mu * z) * E) / (2 - mu * z));
/** For one line: `same[x]` is the pixel to the right that must have the same colour, or x itself. */
export function link(z: Float32Array, o: number, w: number, E: number, mu: number, same: Int32Array): void {
  for (let x = 0; x < w; x++) same[x] = x;
  const k = 2 / (mu * E);
  for (let x = 0; x < w; x++) {
    const zx = z[o + x], s = separation(zx, E, mu); let l = x - (s >> 1), r = l + s; if (l < 0 || r >= w) continue;
    // hidden surface removal: does anything stand in the way of either eye?
    let t = 1, zt = 0, seen = true; const dz = (2 - mu * zx) * k; do { zt = zx + dz * t; if (x - t >= 0 && z[o + x - t] >= zt) seen = false; if (x + t < w && z[o + x + t] >= zt) seen = false; t++; } while (seen && zt < 1);
    if (!seen) continue;
    let q = same[l]; while (q !== l && q !== r) { if (q < r) { l = q; q = same[l]; } else { same[l] = r; l = r; r = q; q = same[l]; } } same[l] = r;
  }
}
export type Pattern = 'bw' | 'colour' | 'leaves' | 'waves';
const hash = (x: number, y: number, s = 0): number => { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** One vertical strip of wallpaper, `tw` wide, as packed RGBA. It repeats seamlessly in x only as far as the stereogram needs. */
export function strip(kind: Pattern, tw: number, h: number, dot: number): Uint32Array {
  const out = new Uint32Array(tw * h), put = (r: number, g: number, b: number) => ((255 << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0, pal = [[24, 42, 66], [196, 78, 40], [236, 190, 92], [240, 232, 210], [46, 120, 118]];
  for (let y = 0; y < h; y++) for (let x = 0; x < tw; x++) {
    const a = Math.floor(x / dot), b = Math.floor(y / dot), n = hash(a, b); let c = [0, 0, 0];
    if (kind === 'bw') { const v = n < 0.5 ? 18 : 238; c = [v, v, v]; } else if (kind === 'colour') c = pal[Math.floor(n * 5)];
    else if (kind === 'waves') { const v = Math.sin((x / tw) * TAU * 2 + Math.sin(y * 0.045) * 2.2) + Math.sin(y * 0.11 + Math.sin((x / tw) * TAU) * 2) + (n - 0.5) * 1.6, q = Math.max(0, Math.min(1, v * 0.25 + 0.5)); c = [20 + 215 * q, 52 + 160 * q * q + 20 * n, 92 + 60 * (1 - q)]; }
    else { let best = 9, id = 0; const G = 26, nx = Math.max(1, Math.round(tw / G)), gw = tw / nx, gx = Math.floor(x / gw), gy = Math.floor(y / G); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const ix = (((gx + i) % nx) + nx) % nx, iy = gy + j, px = (gx + i + 0.2 + 0.6 * hash(ix, iy, 1)) * gw, py = (iy + 0.2 + 0.6 * hash(ix, iy, 2)) * G, an = hash(ix, iy, 3) * TAU, dx = x - px, dy = y - py, u = dx * Math.cos(an) + dy * Math.sin(an), v = dy * Math.cos(an) - dx * Math.sin(an), d = Math.hypot(u / 15, v / (7.5 * Math.sqrt(Math.max(0.02, 1 - (u / 15) ** 2)))), k = d + hash(ix, iy, 5) * 0.3; if (d < 1 && k < best) { best = k; id = 1 + Math.floor(hash(ix, iy, 4) * 3) + (Math.abs(v) < 0.9 ? 10 : 0); } } const L3 = [[16, 34, 26], [66, 128, 62], [150, 168, 64], [196, 112, 46]], e = L3[id % 10], g = id > 9 ? 1.35 : 1, q = 0.78 + n * 0.44; c = [Math.min(255, e[0] * g * q), Math.min(255, e[1] * g * q), Math.min(255, e[2] * g * q)]; }
    out[y * tw + x] = put(c[0], c[1], c[2]);
  }
  return out;
}
/** Whole picture, coloured from the middle outwards so that the pattern is distorted as little as possible. `period` is the spacing of the background, half the eye distance `E`. */
export function autostereogram(z: Float32Array, w: number, h: number, period: number, mu: number, tile: Uint32Array, out: Uint32Array): void {
  const E = 2 * period, same = new Int32Array(w), prev = new Int32Array(w), c = (w - period) >> 1;
  for (let y = 0; y < h; y++) {
    link(z, y * w, w, E, mu, same); prev.fill(-1); for (let x = c; x < w; x++) if (same[x] !== x) prev[same[x]] = x; const o = y * w, ty = y * period;
    for (let x = c; x < w; x++) out[o + x] = prev[x] >= 0 ? out[o + prev[x]] : tile[ty + (x % period)];
    for (let x = c - 1; x >= 0; x--) out[o + x] = same[x] === x ? tile[ty + (x % period)] : out[o + same[x]];
  }
}
