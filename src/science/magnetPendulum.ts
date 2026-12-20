/**
 * Pendulum over magnets in the plane of the plate (small swing approximation): a spring towards the middle,
 * friction, and magnets that pull with the inverse square of the distance. `h` is the height of the bob above the plate.
 *   a = -k r - c v + sum_i q (r_i - r) / (|r_i - r|^2 + h^2)^(3/2)
 */
export interface MagnetSystem { k: number; c: number; q: number; h: number; magnets: [number, number][] }
export const DT = 0.02;
const acc = (S: MagnetSystem, x: number, y: number, u: number, v: number): [number, number] => { let ax = -S.k * x - S.c * u, ay = -S.k * y - S.c * v; for (const [mx, my] of S.magnets) { const dx = mx - x, dy = my - y, d = dx * dx + dy * dy + S.h * S.h, w = S.q / (d * Math.sqrt(d)); ax += w * dx; ay += w * dy; } return [ax, ay]; };
/** One RK4 step of [x, y, vx, vy]. The shader that paints the map uses exactly the same formulas. */
export function magnetStep(S: MagnetSystem, s: Float64Array | number[], h = DT, fx = 0, fy = 0): void {
  const [x, y, u, v] = s, a = acc(S, x, y, u, v); a[0] += fx; a[1] += fy; const u2 = u + 0.5 * h * a[0], v2 = v + 0.5 * h * a[1], b = acc(S, x + 0.5 * h * u, y + 0.5 * h * v, u2, v2); b[0] += fx; b[1] += fy;
  const u3 = u + 0.5 * h * b[0], v3 = v + 0.5 * h * b[1], c = acc(S, x + 0.5 * h * u2, y + 0.5 * h * v2, u3, v3); c[0] += fx; c[1] += fy; const u4 = u + h * c[0], v4 = v + h * c[1], d = acc(S, x + h * u3, y + h * v3, u4, v4); d[0] += fx; d[1] += fy;
  s[0] = x + (h / 6) * (u + 2 * u2 + 2 * u3 + u4); s[1] = y + (h / 6) * (v + 2 * v2 + 2 * v3 + v4); s[2] = u + (h / 6) * (a[0] + 2 * b[0] + 2 * c[0] + d[0]); s[3] = v + (h / 6) * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
}
export const magnetEnergy = (S: MagnetSystem, s: ArrayLike<number>): number => { let e = 0.5 * (s[2] ** 2 + s[3] ** 2) + 0.5 * S.k * (s[0] ** 2 + s[1] ** 2); for (const [x, y] of S.magnets) e -= S.q / Math.sqrt((x - s[0]) ** 2 + (y - s[1]) ** 2 + S.h ** 2); return e; };
export const nearest = (S: MagnetSystem, x: number, y: number): number => { let b = 0, d = Infinity; S.magnets.forEach(([mx, my], i) => { const q = (mx - x) ** 2 + (my - y) ** 2; if (q < d) { d = q; b = i; } }); return b; };
/** Magnet that catches a bob released at rest, and the time of the last change of the nearest magnet. */
export function basin(S: MagnetSystem, x: number, y: number, tMax = 60): { magnet: number; time: number } { const s = [x, y, 0, 0]; let m = nearest(S, x, y), time = 0; for (let t = 0; t < tMax; t += DT) { magnetStep(S, s); const n = nearest(S, s[0], s[1]); if (n !== m) { m = n; time = t; } } return { magnet: m, time }; }
export const ring = (n: number, r: number, turn = Math.PI / 2): [number, number][] => Array.from({ length: n }, (_, i) => [r * Math.cos(turn + (i / n) * 2 * Math.PI), r * Math.sin(turn + (i / n) * 2 * Math.PI)]);
