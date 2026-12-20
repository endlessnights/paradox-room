/** Voronoi cells in space by cutting a box with half spaces, and cells in the plane for any metric by painting a raster. Pure maths. */
import { orderConvex } from './polytopes';
export type P3 = [number, number, number];
export type P2 = [number, number];
export interface CellFace { /** Neighbour, or -1 to -6 for the walls of the box. */ id: number; pts: P3[] }
export type Cell3 = CellFace[];

export function boxCell(h: P3): Cell3 {
  const out: Cell3 = [];
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const p: P3 = [0, 0, 0]; p[a] = s * h[a]; p[b] = u * h[b] * s; p[c] = v * h[c]; return p; }); out.push({ id: -1 - out.length, pts }); }
  return out;
}
/** Keeps the part of a convex cell where n·x ≤ d. */
export function cutCell(cell: Cell3, n: P3, d: number, id: number): Cell3 {
  const out: Cell3 = [], cap: P3[] = []; let cut = false;
  for (const f of cell) {
    const s = f.pts.map((p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d); if (s.every((x) => x <= 1e-9)) { out.push(f); continue; }
    cut = true; const pts: P3[] = [];
    f.pts.forEach((p, i) => {
      const j = (i + 1) % f.pts.length, q = f.pts[j]; if (s[i] <= 0) pts.push(p);
      if (s[i] <= 0 !== s[j] <= 0) { const t = s[i] / (s[i] - s[j]), x: P3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; pts.push(x); if (!cap.some((c) => Math.abs(c[0] - x[0]) + Math.abs(c[1] - x[1]) + Math.abs(c[2] - x[2]) < 1e-9)) cap.push(x); }
    });
    if (pts.length > 2) out.push({ id: f.id, pts });
  }
  if (cut && cap.length > 2) { // the fresh wall, ordered around its normal
    const c: P3 = [0, 0, 0], l = Math.hypot(...n), m = n.map((x) => x / l); for (const p of cap) for (let i = 0; i < 3; i++) c[i] += p[i] / cap.length;
    const o = orderConvex(cap.map((p) => p.map((x, i) => x - c[i] + m[i]) as P3)); out.push({ id, pts: o.map((p) => p.map((x, i) => x + c[i] - m[i]) as P3) });
  }
  return out;
}
export function voronoi3(sites: P3[], half: P3): Cell3[] {
  return sites.map((a, i) => {
    let cell = boxCell(half), reach = Infinity; const near = sites.map((b, j) => ({ j, d: (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2 })).filter((q) => q.j !== i).sort((x, y) => x.d - y.d);
    for (const { j, d } of near) {
      if (d > 4 * reach) break;
      const b = sites[j], n: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; cell = cutCell(cell, n, (b[0] ** 2 + b[1] ** 2 + b[2] ** 2 - a[0] ** 2 - a[1] ** 2 - a[2] ** 2) / 2, j);
      reach = 0; for (const f of cell) for (const p of f.pts) reach = Math.max(reach, (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2 + (p[2] - a[2]) ** 2);
    }
    return cell;
  });
}
/** Volume, surface and centroid of a convex cell; `o` is any point inside. */
export function measure(cell: Cell3, o: P3): { volume: number; area: number; centre: P3 } {
  let volume = 0, area = 0; const c: P3 = [0, 0, 0], rel = (p: P3) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  for (const f of cell) for (let i = 1; i + 1 < f.pts.length; i++) {
    const u = rel(f.pts[0]), v = rel(f.pts[i]), w = rel(f.pts[i + 1]), t = Math.abs(u[0] * (v[1] * w[2] - v[2] * w[1]) + u[1] * (v[2] * w[0] - v[0] * w[2]) + u[2] * (v[0] * w[1] - v[1] * w[0])) / 6; volume += t; for (let k = 0; k < 3; k++) c[k] += (t * (u[k] + v[k] + w[k])) / 4;
    const e = v.map((x, k) => x - u[k]), g = w.map((x, k) => x - u[k]); area += Math.hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]) / 2;
  }
  return { volume, area, centre: volume > 0 ? [o[0] + c[0] / volume, o[1] + c[1] / volume, o[2] + c[2] / volume] : o };
}

export type Metric = 'euclid' | 'taxi' | 'chess' | 'weight';
/** A trace of the ordinary distance settles the draws: in the taxi and chess metrics whole regions can be equally far from two sites. */
export const distance = (m: Metric, dx: number, dy: number, w = 0): number => (m === 'taxi' ? Math.abs(dx) + Math.abs(dy) + 1e-3 * Math.hypot(dx, dy) : m === 'chess' ? Math.max(Math.abs(dx), Math.abs(dy)) + 1e-3 * Math.hypot(dx, dy) : m === 'weight' ? dx * dx + dy * dy - w : Math.hypot(dx, dy));
/** Paints an n by n raster over -1..1 with the number of the nearest site, only inside the unit disc. Returns centroids, shares of the area and pairs of neighbours. */
export function paint(sites: P2[], metric: Metric, weights: number[], n: number): { centre: P2[]; share: number[]; pairs: [number, number][] } {
  const id = new Int16Array(n * n).fill(-1), sum = sites.map(() => [0, 0, 0]), set = new Set<number>(), k = sites.length; let all = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * 2 - 1, y = ((j + 0.5) / n) * 2 - 1; if (x * x + y * y > 1) continue;
    let b = -1, bd = Infinity; for (let s = 0; s < k; s++) { const d = distance(metric, x - sites[s][0], y - sites[s][1], weights[s]); if (d < bd) { bd = d; b = s; } } if (b < 0) continue;
    id[j * n + i] = b; const q = sum[b]; q[0] += x; q[1] += y; q[2]++; all++; for (const o of [i ? id[j * n + i - 1] : -1, j ? id[(j - 1) * n + i] : -1]) if (o >= 0 && o !== b) set.add(Math.min(o, b) * 1000 + Math.max(o, b));
  }
  return { centre: sum.map((q, i) => (q[2] ? [q[0] / q[2], q[1] / q[2]] : sites[i])), share: sum.map((q) => q[2] / Math.max(1, all)), pairs: [...set].map((x) => [Math.floor(x / 1000), x % 1000]) };
}
/** Delaunay triangulation by Bowyer and Watson; points within about -1..1. */
export function delaunay(p: P2[]): [number, number, number][] {
  const n = p.length, P: P2[] = [...p, [-4000, -3000], [4000, -3000], [0, 5000]]; let T: [number, number, number][] = [[n, n + 1, n + 2]];
  const inside = ([a, b, c]: number[], q: P2) => { const [A, B, C] = [P[a], P[b], P[c]].map((v) => [v[0] - q[0], v[1] - q[1]]), s = (A[0] ** 2 + A[1] ** 2) * (B[0] * C[1] - C[0] * B[1]) - (B[0] ** 2 + B[1] ** 2) * (A[0] * C[1] - C[0] * A[1]) + (C[0] ** 2 + C[1] ** 2) * (A[0] * B[1] - B[0] * A[1]); return s > 0; };
  for (let i = 0; i < n; i++) {
    const bad = T.filter((t) => inside(t, P[i])), rim: [number, number][] = []; for (const t of bad) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; if (!bad.some((u) => u !== t && u.includes(a) && u.includes(b))) rim.push([a, b]); }
    T = T.filter((t) => !bad.includes(t)); for (const [a, b] of rim) T.push([a, b, i]);
  }
  return T.filter((t) => t.every((i) => i < n));
}
