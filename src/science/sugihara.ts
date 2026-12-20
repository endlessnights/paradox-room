/** Ambiguous cylinders after Kokichi Sugihara: one space curve that looks like two different plane curves from two places. Pure maths. */
import type { P3 } from './perspective';

/** A plane picture given by its upper and lower edge over x in -1..1; "up" is away from the beholder. */
export interface Outline { up(x: number): number; down(x: number): number; jumps?: number[] }
const sq = (v: number) => Math.sqrt(Math.max(0, v)), lobe = (x: number) => 0.46 + 0.5 * sq(1 - (2 * Math.abs(x) - 1) ** 2) - 0.46 * Math.max(0, Math.abs(x) - 0.5) * 2;
const arrow = (d: number): Outline => { const f = (x: number) => { const u = x * d; return u < 0 ? 0.3 : 0.8 * (1 - u); }; return { up: f, down: (x) => -f(x), jumps: [0] }; };
export const OUTLINES: Record<string, Outline> = {
  circle: { up: (x) => sq(1 - x * x), down: (x) => -sq(1 - x * x) },
  diamond: { up: (x) => 1 - Math.abs(x), down: (x) => Math.abs(x) - 1 },
  right: arrow(1), left: arrow(-1),
  heart: { up: lobe, down: (x) => -0.95 * (1 - Math.abs(x)) ** 0.92 },
  spade: { up: (x) => 0.95 * (1 - Math.abs(x)) ** 0.92, down: (x) => -lobe(x) },
  hexagon: { up: (x) => Math.min(0.866, 1.732 * (1 - Math.abs(x))), down: (x) => -Math.min(0.866, 1.732 * (1 - Math.abs(x))) },
  star: { up: (x) => (1 - sq(Math.abs(x))) ** 1.35 * 1.0, down: (x) => -((1 - sq(Math.abs(x))) ** 1.35) },
};
/**
 * The point seen by `e1` as (x, h, za) and by `e2` as (x, h, zb). Both eyes lie on one line parallel to z at x = 0, so the two sight lines share a plane
 * and meet exactly: E + s (A - E) with one common s.
 */
export function meet(e1: P3, e2: P3, h: number, x: number, za: number, zb: number): P3 {
  const D = e2[2] - e1[2], s = D / (za - zb + D); return [x * s, e1[1] + s * (h - e1[1]), e1[2] + s * (za - e1[2])];
}
/** Where the sight line from `e` through `p` meets the plane y = h. */
export function onPlane(e: P3, p: P3, h: number): P3 { const s = (h - e[1]) / (p[1] - e[1]); return [e[0] + s * (p[0] - e[0]), h, e[2] + s * (p[2] - e[2])]; }
/** Closed rim curve: picture `a` from e1 (which looks along -z), picture `b` from e2 (looking along +z). `r` is the half width, `k` shrinks the picture for the inner edge. */
export function rim(e1: P3, e2: P3, h: number, a: Outline, b: Outline, r: number, n: number, k = 1): { p: P3[]; a: P3[]; b: P3[] } {
  const xs: [number, number][] = [], j = new Set([...(a.jumps ?? []), ...(b.jumps ?? [])]); for (let i = 0; i <= n; i++) { const x = -Math.cos((i / n) * Math.PI); if ([...j].some((q) => Math.abs(q - x) < 1e-6)) continue; xs.push([x, x]); } for (const q of j) { xs.push([q, q - 1e-9]); xs.push([q, q + 1e-9]); } xs.sort((p, q) => p[1] - q[1]);
  const out = { p: [] as P3[], a: [] as P3[], b: [] as P3[] }, put = (x: number, u: number, v: number) => { const X = x * r * k, za = -u * r * k, zb = v * r * k; out.p.push(meet(e1, e2, h, X, za, zb)); out.a.push([X, h, za]); out.b.push([X, h, zb]); };
  // the side nearer to e2 is the upper edge for e1 and the lower edge for e2
  for (const [x, f] of xs) put(x, a.up(f), b.down(f)); for (const [x, f] of [...xs].reverse()) put(x, a.down(f), b.up(f)); return out;
}
