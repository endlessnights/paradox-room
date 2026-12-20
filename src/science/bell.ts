/** Two polarisation-entangled photons, analysers at any angle, and the best a local hidden-variable model can do. Angles in radians. */
export type Model = 'quantum' | 'hidden';
/** Correlation of the two answers (+1 equal, -1 opposite) for the state (|HH> + |VV>) / sqrt 2 with visibility v. */
export const quantumE = (a: number, b: number, v = 1): number => v * Math.cos(2 * (a - b));
/** Every pair carries one secret polarisation; each analyser answers by whether it is closer to its axis or across it. */
export const hiddenE = (a: number, b: number, v = 1): number => { let d = Math.abs(a - b) % Math.PI; if (d > Math.PI / 2) d = Math.PI - d; return v * (1 - (4 * d) / Math.PI); };
export const correlation = (m: Model, a: number, b: number, v = 1): number => (m === 'quantum' ? quantumE(a, b, v) : hiddenE(a, b, v));
/** One pair: answers of both sides. Each side alone is a fair coin for any setting of the other. */
export function samplePair(m: Model, a: number, b: number, v = 1, rnd: () => number = Math.random): [1 | -1, 1 | -1] {
  const coin = (): 1 | -1 => (rnd() < 0.5 ? 1 : -1); if (rnd() >= v) return [coin(), coin()];
  if (m === 'hidden') { const l = rnd() * Math.PI, f = (x: number): 1 | -1 => (Math.cos(2 * (x - l)) >= 0 ? 1 : -1); return [f(a), f(b)]; }
  const A = coin(), same = rnd() < (1 + Math.cos(2 * (a - b))) / 2; return [A, (same ? A : -A) as 1 | -1];
}
/** Clauser, Horne, Shimony, Holt: S = E(a,b) - E(a,b') + E(a',b) + E(a',b'). */
export const chsh = (E: (a: number, b: number) => number, a: number, a2: number, b: number, b2: number): number => E(a, b) - E(a, b2) + E(a2, b) + E(a2, b2);
export const CLASSICAL = 2, TSIRELSON = 2 * Math.SQRT2;

/** Counts for the four combinations of settings. */
export class Tally {
  readonly n = [0, 0, 0, 0]; readonly sum = [0, 0, 0, 0];
  /** Answers "+" of the left side, sorted by the setting of the right side, and the other way round. */
  readonly left = [[0, 0], [0, 0]]; readonly right = [[0, 0], [0, 0]];
  add(i: 0 | 1, j: 0 | 1, A: number, B: number): void { const k = i * 2 + j; this.n[k]++; this.sum[k] += A * B; this.left[j][0]++; if (A > 0) this.left[j][1]++; this.right[i][0]++; if (B > 0) this.right[i][1]++; }
  clear(): void { this.n.fill(0); this.sum.fill(0); for (const s of [...this.left, ...this.right]) s.fill(0); }
  E(k: number): number { return this.n[k] ? this.sum[k] / this.n[k] : 0; }
  get total(): number { return this.n[0] + this.n[1] + this.n[2] + this.n[3]; }
  get S(): number { return this.E(0) - this.E(1) + this.E(2) + this.E(3); }
  /** One standard error of S. */
  get error(): number { let v = 0; for (let k = 0; k < 4; k++) { if (!this.n[k]) return Infinity; v += Math.max(1 - this.E(k) ** 2, 1 / this.n[k]) / this.n[k]; } return Math.sqrt(v); }
}
