/**
 * A frictionless ball among round pegs inside a rectangle, with a constant pull along -y.
 * Flights are exact parabolas; every hit is found to the last digit of double precision. So two machines
 * started from the same numbers stay equal for ever, and any difference comes from the start alone.
 */
export interface Peg { x: number; y: number; r: number }
export interface Table { w: number; h: number; pegs: Peg[]; g: number; ball: number }
/** [x, y, vx, vy] */
export type Ball = Float64Array;
export const STEP = 1 / 1200;

const sdf = (T: Table, p: Peg, x: number, y: number): number => Math.hypot(x - p.x, y - p.y) - p.r - T.ball;
/** One step of fixed length. Calls `onHit` for bounces: peg index, or -1 for a wall. */
export function stepBall(T: Table, s: Ball, h = STEP, onHit?: (i: number, x: number, y: number) => void): void {
  let left = h, guard = 0; const W = T.w / 2 - T.ball, H = T.h / 2 - T.ball;
  while (left > 0 && guard++ < 8) {
    const x = s[0], y = s[1], u = s[2], v = s[3], X = (t: number) => x + u * t, Y = (t: number) => y + v * t - 0.5 * T.g * t * t, nx = X(left), ny = Y(left); let hit = -2, when = left;
    const root = (f: (t: number) => number): number => { let a = 0, b = when; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (f(m) < 0) b = m; else a = m; } return a; };
    const tryHit = (f: (t: number) => number, id: number) => { if (f(when) < 0) { const t = f(0) <= 0 ? 0 : root(f); if (t < when || hit === -2) { when = t; hit = id; } } };
    if (Math.abs(nx) > W) tryHit((t) => W - Math.abs(X(t)), -1); if (Math.abs(ny) > H) tryHit((t) => H - Math.abs(Y(t)), -3);
    for (let i = 0; i < T.pegs.length; i++) { const p = T.pegs[i], R = p.r + T.ball + 0.02; if (Math.abs(nx - p.x) < R && Math.abs(ny - p.y) < R) tryHit((t) => sdf(T, p, X(t), Y(t)), i); }
    if (hit === -2) { s[0] = nx; s[1] = ny; s[3] = v - T.g * left; return; }
    s[0] = X(when); s[1] = Y(when); s[3] = v - T.g * when; left -= when;
    if (hit === -1) { if (s[0] * s[2] > 0) s[2] = -s[2]; } else if (hit === -3) { if (s[1] * s[3] > 0) s[3] = -s[3]; }
    else { const p = T.pegs[hit]; let a = s[0] - p.x, b = s[1] - p.y; const l = Math.hypot(a, b); a /= l; b /= l; const d = s[2] * a + s[3] * b; if (d < 0) { s[2] -= 2 * d * a; s[3] -= 2 * d * b; } }
    onHit?.(hit === -3 ? -1 : hit, s[0], s[1]); if (when <= 0) left -= 1e-9;
  }
}
export const ballEnergy = (T: Table, s: Ball): number => 0.5 * (s[2] * s[2] + s[3] * s[3]) + T.g * s[1];
/** Time until two balls that start 10^-digits apart are `limit` metres apart, or `max`. */
export function failTime(T: Table, start: ArrayLike<number>, digits: number, limit = 0.03, max = 60, h = STEP): number {
  const a = Float64Array.from(start), b = Float64Array.from(start); b[0] += 10 ** -digits; let t = 0; while (t < max) { stepBall(T, a, h); stepBall(T, b, h); t += h; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > limit) return t; } return max;
}
/** Staggered field of pegs, five big bumpers in the middle and small ones around them. */
export function bagatelle(w: number, h: number, g: number): Table {
  const pegs: Peg[] = [[0, 0.18, 0.05], [-0.14, 0.06, 0.042], [0.14, 0.06, 0.042], [-0.075, -0.1, 0.036], [0.075, -0.1, 0.036], [0, -0.24, 0.045], [-0.17, -0.22, 0.02], [0.17, -0.22, 0.02], [-0.18, 0.24, 0.02], [0.18, 0.24, 0.02], [0, 0.34, 0.016], [-0.1, 0.33, 0.012], [0.1, 0.33, 0.012], [-0.09, -0.33, 0.016], [0.09, -0.33, 0.016]].map(([x, y, r]) => ({ x: (x * w) / 0.5, y: (y * h) / 0.86, r: (r * w) / 0.5 }));
  return { w, h, pegs, g, ball: 0.011 };
}
