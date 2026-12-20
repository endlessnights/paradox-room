/**
 * The walk of the benchmark: one closed tour through the whole museum, the same for every build,
 * renderer and profile. Pure data and geometry, so that the command-line tools can use it too.
 */
export type P3 = [number, number, number];
const G = 1.66, U = 7.66; // eye height on the ground floor and in the galleries

/** Atrium, topology, optics, quantum, cosmos, non-Euclidean wing, fractals, waves, chaos, atrium. Keeps clear of exhibits and walkable portals. */
export const ROUTE: { p: P3; zone: string }[] = [
  ['atrium', 0, G, 11], ['atrium', -8, G, 5], ['topology', -15, G, 5], ['topology', -25, G, 4.5], ['optics', -25, G, 9], ['optics', -25, G, 13], ['optics', -29.5, G, 15], ['optics', -29.5, G, 18.8], ['optics', -24.5, G, 19.3], ['optics', -20.3, G, 16], ['optics', -24.5, G, 10.5],
  ['topology', -25, G, 4.5], ['topology', -28, G, 0], ['topology', -25.5, G, -4.5], ['quantum', -25, G, -8.5], ['quantum', -25, G, -13], ['quantum', -31, G, -18.5], ['quantum', -22, G, -17], ['quantum', -17, G, -16.5], ['cosmos', -12, G, -16.5], ['cosmos', -9, G, -14], ['cosmos', 0, G, -13.5], ['atrium', 0, G, -8], ['atrium', 6, 4.5, -5], ['atrium', 12, 8.6, -4],
  ['fractals', 16.5, U, -3.5], ['fractals', 25, U, -5], ['noneuclid', 25, U, -10], ['noneuclid', 29.3, U, -11], ['noneuclid', 29, U, -16], ['noneuclid', 21, U, -16.5], ['noneuclid', 20.5, U, -11], ['noneuclid', 24, U, -9.8], ['fractals', 25, U, -5], ['fractals', 26, U, 4], ['fractals', 27, U, 12], ['fractals', 24.5, U, 18], ['fractals', 23.5, U, 8], ['fractals', 16.5, U, 3],
  ['atrium', 11, 7, 1], ['atrium', 6, 3.5, -5], ['atrium', 0, G, -9], ['cosmos', 3, G, -14], ['cosmos', 8.8, G, -16.5], ['waves', 15, G, -16.5], ['waves', 21.5, G, -16], ['waves', 25, G, -14], ['waves', 25, G, -9], ['chaos', 25, G, 0], ['chaos', 16, G, 0], ['atrium', 8, G, 1], ['atrium', 0, G, 11],
].map(([zone, x, y, z]) => ({ p: [x, y, z] as P3, zone: zone as string }));

/** Fixed cameras: eye, target. */
export const STATIONS: { id: string; eye: P3; to: P3 }[] = [
  { id: 'atrium', eye: [0, G, 13.4], to: [0, 5.1, 0] }, { id: 'topology', eye: [-15.5, G, 5], to: [-30, 1.4, -1] }, { id: 'optics', eye: [-25, G, 12.2], to: [-26, 1.1, 20] }, { id: 'quantum', eye: [-25, G, -12], to: [-27, 1.2, -21] }, { id: 'noneuclid', eye: [25, U, -9.6], to: [24, 7.2, -20] },
  { id: 'fractals', eye: [24, U, 8], to: [32, 7.4, 14] }, { id: 'cosmos', eye: [0, G, -11], to: [0, 2.2, -21] }, { id: 'waves', eye: [25, G, -13], to: [27, 1.1, -22] }, { id: 'chaos', eye: [16, G, 0], to: [32, 1.2, 0] }, { id: 'mathart', eye: [-24, U, 12], to: [-30, 7.2, 2] }, { id: 'gallery', eye: [15, U, 0], to: [-30, 7, 2] },
];
/** One complex exhibit per zone; the benchmark stands in front of it and turns its knobs. */
export const HANDS_ON = ['hypersculpture', 'eversion', 'double-slit', 'ripple-tank', 'mandelbulb', 'black-hole'];

const seg: number[] = [0];
for (let i = 1; i < ROUTE.length; i++) { const a = ROUTE[i - 1].p, b = ROUTE[i].p; seg.push(seg[i - 1] + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
export const ROUTE_LENGTH = seg[seg.length - 1];

/** Point of the tour after `s` metres, with rounded corners. */
export function pointAt(s: number): { p: P3; zone: string } {
  const R = 0.9, at = (q: number): { p: P3; i: number } => { q = Math.max(0, Math.min(ROUTE_LENGTH, q)); let i = 1; while (i < seg.length - 1 && seg[i] < q) i++; const a = ROUTE[i - 1].p, b = ROUTE[i].p, k = (q - seg[i - 1]) / Math.max(1e-6, seg[i] - seg[i - 1]); return { p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], i }; };
  const n = 5, p: P3 = [0, 0, 0]; for (let j = 0; j < n; j++) { const q = at(s + R * ((2 * j) / (n - 1) - 1)).p; for (let c = 0; c < 3; c++) p[c] += q[c] / n; }
  return { p, zone: ROUTE[at(s).i - 1].zone };
}
/** Eye and target: the visitor looks ahead and glances to both sides. */
export function poseAt(s: number): { eye: P3; to: P3; zone: string } {
  const a = pointAt(s), b = pointAt(Math.min(ROUTE_LENGTH, s + 2.5)).p, c = pointAt(Math.max(0, s - 0.5)).p, dx = b[0] - c[0], dz = b[2] - c[2], yaw = Math.atan2(dx, dz) + 0.55 * Math.sin(s * 0.45);
  return { eye: a.p, to: [a.p[0] + Math.sin(yaw) * 4, a.p[1] - 0.15, a.p[2] + Math.cos(yaw) * 4], zone: a.zone };
}

export interface FrameStats { frames: number; fps: number; mean: number; median: number; p95: number; p99: number; low1: number; low01: number; max: number; over33: number; over50: number; over100: number }
/** Frame-time statistics. `low1` and `low01` are the frame rates of the slowest 1 % and 0.1 % of the frames. */
export function frameStats(ms: ArrayLike<number>): FrameStats {
  const s = Float64Array.from(ms).sort(), n = s.length, r = (v: number) => +v.toFixed(2); if (!n) return { frames: 0, fps: 0, mean: 0, median: 0, p95: 0, p99: 0, low1: 0, low01: 0, max: 0, over33: 0, over50: 0, over100: 0 };
  let sum = 0; for (const v of s) sum += v; const q = (k: number) => s[Math.min(n - 1, Math.floor(n * k))], low = (k: number) => { const m = Math.max(1, Math.round(n * k)); let t = 0; for (let i = n - m; i < n; i++) t += s[i]; return (1000 * m) / t; }, over = (v: number) => { let c = 0; for (let i = n - 1; i >= 0 && s[i] > v; i--) c++; return c; };
  return { frames: n, fps: r((1000 * n) / sum), mean: r(sum / n), median: r(q(0.5)), p95: r(q(0.95)), p99: r(q(0.99)), low1: r(low(0.01)), low01: r(low(0.001)), max: r(s[n - 1]), over33: over(33.4), over50: over(50), over100: over(100) };
}
