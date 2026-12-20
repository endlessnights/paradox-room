/**
 * Light inside a falling jet of water (Colladon 1841, Tyndall 1854): free fall of the jet, its narrowing,
 * and rays in the middle plane that bounce between the two walls and leak by the Fresnel law. Metres, radians, y up.
 */
import { fresnel } from './rays2d';

export const G = 9.81;
/** Torricelli: speed of a jet under `h` metres of water. */
export const torricelli = (h: number): number => Math.sqrt(2 * G * Math.max(0, h));

export interface JetPoint { x: number; y: number; r: number; tx: number; ty: number }
/** Point of the axis `t` seconds after the nozzle, for a horizontal start with speed `v` and radius `r0`. */
export function jetPoint(v: number, r0: number, t: number): JetPoint {
  const vy = -G * t, u = Math.hypot(v, vy); return { x: v * t, y: -0.5 * G * t * t, r: r0 * Math.sqrt(v / u), tx: v / u, ty: vy / u };
}
/** Radius of curvature of the axis at the nozzle. */
export const nozzleBend = (v: number): number => (v * v) / G;

export interface Leak { x: number; y: number; dx: number; dy: number; power: number; k: number; side: 1 | -1 }
export interface GuideResult {
  /** Power inside the jet after each of the `n` pieces, 1 at the nozzle. */
  inside: Float32Array;
  /** Power lost through the upper and the lower wall in each piece. */
  up: Float32Array; down: Float32Array;
  out: number; leaks: Leak[];
  /** Smallest angle of incidence (from the normal) met in the first `bounces` hits, and the number of hits. */
  flattest: number; bounces: number;
  paths: number[][];
}
/**
 * Traces `rays` parallel rays that enter at the angle `angle` above the axis. `fall` is the height of the fall,
 * `keep` the number of paths to remember (x, y, power triples).
 */
export function traceJet(o: { v: number; r0: number; fall: number; index: number; angle: number; rays?: number; n?: number; keep?: number }): GuideResult {
  const n = o.n ?? 128, rays = o.rays ?? 41, T = Math.sqrt((2 * o.fall) / G), inside = new Float32Array(n), up = new Float32Array(n), down = new Float32Array(n), leaks: Leak[] = [], paths: number[][] = [], U = new Float64Array(2 * (n + 1)), D = new Float64Array(2 * (n + 1));
  for (let i = 0; i <= n; i++) { const p = jetPoint(o.v, o.r0, (T * i) / n); U[2 * i] = p.x - p.ty * p.r; U[2 * i + 1] = p.y + p.tx * p.r; D[2 * i] = p.x + p.ty * p.r; D[2 * i + 1] = p.y - p.tx * p.r; }
  let out = 0, flattest = Math.PI / 2, bounces = 0; const every = o.keep ? Math.max(1, Math.floor(rays / o.keep)) : 0;
  for (let j = 0; j < rays; j++) {
    let x = 0, y = o.r0 * 0.94 * (rays > 1 ? (2 * j) / (rays - 1) - 1 : 0), dx = Math.cos(o.angle), dy = Math.sin(o.angle), w = 1 / rays, k = 0, last = 0; const path = every && j % every === Math.floor(every / 2) ? [x, y, w * rays] : null;
    for (let hop = 0; hop < 400; hop++) {
      let best = Infinity, bk = -1, bs: 1 | -1 = 1, nx = 0, ny = 0;
      for (let i = k; i < n && bk < 0; i++) for (const s of [1, -1] as const) {
        const W = s > 0 ? U : D; if (i === k && s === last) continue;
        const ax = W[2 * i], ay = W[2 * i + 1], ex = W[2 * i + 2] - ax, ey = W[2 * i + 3] - ay, det = dx * ey - dy * ex; if (Math.abs(det) < 1e-15) continue;
        const px = ax - x, py = ay - y, t = (px * ey - py * ex) / det, q = (px * dy - py * dx) / det; if (t > 1e-9 && q >= -1e-9 && q <= 1 + 1e-9 && t < best) { const l = Math.hypot(ex, ey); best = t; bk = i; bs = s; nx = (-ey / l) * s; ny = (ex / l) * s; }
      }
      if (bk < 0) { out += w; for (let i = k; i < n; i++) inside[i] += w; if (path) { const e = jetPoint(o.v, o.r0, T), t = Math.max(0, (e.x - x) * e.tx + (e.y - y) * e.ty) / Math.max(0.2, dx * e.tx + dy * e.ty); path.push(x + dx * t, y + dy * t, w * rays); } break; }
      x += dx * best; y += dy * best; for (let i = k; i < bk; i++) inside[i] += w; k = bk; last = bs; bounces++;
      const c = Math.min(1, Math.abs(dx * nx + dy * ny)), f = fresnel(o.index, 1, c), R = (f.Rs + f.Rp) / 2; flattest = Math.min(flattest, Math.acos(c)); if (path) path.push(x, y, w * rays);
      const lost = w * (1 - R); if (lost > 0) { (bs > 0 ? up : down)[bk] += lost; const a = o.index, g = f.ct - a * c; leaks.push({ x, y, dx: a * dx + g * nx, dy: a * dy + g * ny, power: lost, k: bk, side: bs }); w -= lost; }
      const p = 2 * (dx * nx + dy * ny); dx -= p * nx; dy -= p * ny;
      // a ray that has faded or turned round is given up as scattered light at this place
      const seg = jetPoint(o.v, o.r0, (T * (bk + 0.5)) / n); if (w < 0.004 / rays || dx * seg.tx + dy * seg.ty < 0.02 || hop === 399) { (bs > 0 ? up : down)[bk] += w; break; }
    }
    if (path) paths.push(path);
  }
  return { inside, up, down, out, leaks, flattest, bounces, paths };
}
