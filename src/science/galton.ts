/** Random walks of a ball through rows of pins. Pure maths. */
/** Chance of every bin 0..n. Each pin sends the ball right with chance p; with chance `stubborn` the ball just repeats its previous turn. */
export function bins(n: number, p: number, stubborn = 0): number[] {
  let a = new Array(n + 1).fill(0), b = [...a]; if (!n) return [1]; a[1] = p; b[0] = 1 - p; // a: last turn right, b: last turn left
  for (let i = 1; i < n; i++) { const c = new Array(n + 1).fill(0), d = [...c]; for (let k = 0; k <= i; k++) { const R = a[k], S = b[k], r = (1 - stubborn) * p; c[k + 1] += R * (stubborn + r) + S * r; d[k] += R * (1 - stubborn - r) + S * (1 - r); } a = c; b = d; }
  return a.map((x, k) => x + b[k]);
}
export const mean = (q: number[]): number => q.reduce((s, x, k) => s + x * k, 0);
export const spread = (q: number[]): number => { const m = mean(q); return Math.sqrt(q.reduce((s, x, k) => s + x * (k - m) ** 2, 0)); };
/** One walk: true = right. */
export function walk(n: number, p: number, stubborn: number, rnd: () => number): boolean[] { const o: boolean[] = []; for (let i = 0; i < n; i++) o.push(i && rnd() < stubborn ? o[i - 1] : rnd() < p); return o; }
