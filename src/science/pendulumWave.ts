/** A row of pendulums whose periods divide one long cycle: number n makes `first + n` swings in `cycle` seconds. */
export const waveLength = (n: number, first: number, cycle: number, g = 9.81): number => g * (cycle / (first + n) / (2 * Math.PI)) ** 2;
/** Exact period of a pendulum of length L released at angle a (arithmetic-geometric mean). */
export function period(L: number, a: number, g = 9.81): number { let x = 1, y = Math.cos(a / 2); for (let i = 0; i < 20 && Math.abs(x - y) > 1e-15; i++) { const m = (x + y) / 2; y = Math.sqrt(x * y); x = m; } return (2 * Math.PI * Math.sqrt(L / g)) / x; }
/** One Runge-Kutta step of a pendulum with linear friction `b` (1/s). State: angle and angular speed. */
export function swing(s: Float64Array, o: number, w2: number, b: number, h: number): void {
  const a = s[o], v = s[o + 1], f = (x: number, y: number) => -w2 * Math.sin(x) - b * y, k1 = f(a, v), v2 = v + (h / 2) * k1, k2 = f(a + (h / 2) * v, v2), v3 = v + (h / 2) * k2, k3 = f(a + (h / 2) * v2, v3), v4 = v + h * k3, k4 = f(a + h * v3, v4); s[o] = a + (h / 6) * (v + 2 * v2 + 2 * v3 + v4); s[o + 1] = v + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
}
/** How well the row agrees: 1 = all in step. `m` groups: 2 = two opposite camps and so on. */
export function order(phase: ArrayLike<number>, m = 1): number { let c = 0, s = 0; for (let i = 0; i < phase.length; i++) { c += Math.cos(m * phase[i]); s += Math.sin(m * phase[i]); } return Math.hypot(c, s) / phase.length; }
/**
 * Seconds until the whole row is together again after a common release at angle `a`. The strings are cut for small swings; at a larger
 * swing every exact period grows by the same factor, so the row still meets, only later: number 0 makes `first` exact swings.
 */
export const cycleFor = (first: number, cycle: number, a: number, g = 9.81): number => first * period(waveLength(0, first, cycle), a, g);
/** Same motion under another gravity: angles stay, angular speeds scale with √g, so the row keeps its place in the cycle. State: pairs of angle and angular speed. */
export function regravitate(s: Float64Array, from: number, to: number): void { const k = Math.sqrt(to / from); for (let i = 1; i < s.length; i += 2) s[i] *= k; }

