/** Curves of descent between (0, 0) and (w, −d), y up, and the time a ball needs on them. Pure maths. */
export type P2 = [number, number];
const { sin, cos, sqrt, PI } = Math;
/** Cycloid x = R(θ − sin θ), y = −R(1 − cos θ) through the end point: its radius and last angle. */
export function cycloid(w: number, d: number): { R: number; end: number } { let a = 1e-4, b = 2 * PI - 1e-6; for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if ((m - sin(m)) / (1 - cos(m)) < w / d) a = m; else b = m; } const end = (a + b) / 2; return { R: d / (1 - cos(end)), end }; }
export const onCycloid = (R: number, th: number): P2 => [R * (th - sin(th)), -R * (1 - cos(th))];
export function cycloidPath(w: number, d: number, n: number): P2[] { const { R, end } = cycloid(w, d); return Array.from({ length: n + 1 }, (_, i) => onCycloid(R, (end * i) / n)); }
export const line = (w: number, d: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i) => [(w * i) / n, (-d * i) / n]);
/** Circle that starts vertically at the origin and passes through the end. */
export function circle(w: number, d: number, n: number): P2[] { const r = (w * w + d * d) / (2 * w), end = Math.atan2(d, r - w), a = end < 0 ? end + 2 * PI : end; return Array.from({ length: n + 1 }, (_, i) => { const t = (a * i) / n; return [r - r * cos(t), -r * sin(t)]; }); }
/** Quadratic curve with a control point. */
export const bent = (w: number, d: number, c: P2, n: number): P2[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [2 * u * t * c[0] + t * t * w, 2 * u * t * c[1] - t * t * d]; });
/** Arrival times at every point of a path for a start at rest at `from`; `g` already contains the factor for rolling. Infinity where the ball cannot get. */
export function times(p: P2[], g: number, from = 0): number[] {
  const y0 = p[from][1], t = new Array(p.length).fill(0); for (let i = from + 1; i < p.length; i++) { const s = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), h0 = y0 - p[i - 1][1], h1 = y0 - p[i][1]; t[i] = h0 < -1e-9 || h1 < -1e-9 || h0 + h1 <= 0 ? Infinity : t[i - 1] + (2 * s) / (sqrt(2 * g * Math.max(0, h0)) + sqrt(2 * g * Math.max(0, h1))); } return t;
}
/** Exact time along the cycloid from rest at the cusp. */
export const cycloidTime = (w: number, d: number, g: number): number => { const { R, end } = cycloid(w, d); return end * sqrt(R / g); };
/** Position on the path at time t. */
export function at(p: P2[], t: number[], now: number): { p: P2; i: number } { let a = 0, b = t.length - 1; if (now >= t[b]) return { p: p[b], i: b }; while (b - a > 1) { const m = (a + b) >> 1; if (t[m] <= now) a = m; else b = m; } const u = t[b] > t[a] && Number.isFinite(t[b]) ? (now - t[a]) / (t[b] - t[a]) : 0; return { p: [p[a][0] + (p[b][0] - p[a][0]) * u, p[a][1] + (p[b][1] - p[a][1]) * u], i: a + u }; }
