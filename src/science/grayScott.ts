/** Gray-Scott reaction: U + 2V gives 3V, V decays, U is fed. Reference version on the CPU and the table of presets. */
export interface Mix { feed: number; kill: number }
export const DU = 0.2097, DV = 0.105;
export const MIXES = { coral: { feed: 0.0545, kill: 0.062 }, spots: { feed: 0.03, kill: 0.062 }, worms: { feed: 0.054, kill: 0.063 }, mitosis: { feed: 0.0367, kill: 0.0649 }, maze: { feed: 0.029, kill: 0.057 }, holes: { feed: 0.039, kill: 0.058 }, waves: { feed: 0.014, kill: 0.045 } } as const satisfies Record<string, Mix>;
/** One explicit step with dt = 1 on a torus; 9-point Laplacian with weights 0.2 and 0.05. */
export function grayScottStep(u: Float64Array, v: Float64Array, w: number, h: number, m: Mix, ou: Float64Array, ov: Float64Array): void {
  const X = (x: number) => (x + w) % w, Y = (y: number) => ((y + h) % h) * w;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, lap = (a: Float64Array) => 0.2 * (a[Y(y) + X(x - 1)] + a[Y(y) + X(x + 1)] + a[Y(y - 1) + x] + a[Y(y + 1) + x]) + 0.05 * (a[Y(y - 1) + X(x - 1)] + a[Y(y - 1) + X(x + 1)] + a[Y(y + 1) + X(x - 1)] + a[Y(y + 1) + X(x + 1)]) - a[i], r = u[i] * v[i] * v[i];
    ou[i] = u[i] + DU * lap(u) - r + m.feed * (1 - u[i]); ov[i] = v[i] + DV * lap(v) + r - (m.feed + m.kill) * v[i];
  }
}
/** Uniform steady states besides (1, 0): they exist only when feed >= 4 (feed + kill)^2. */
export function steady(m: Mix): { u: number; v: number }[] { const D = 1 - (4 * (m.feed + m.kill) ** 2) / m.feed; if (D < 0) return []; return [1, -1].map((s) => { const u = (1 - s * Math.sqrt(D)) / 2; return { u, v: (m.feed * (1 - u)) / (m.feed + m.kill) }; }); }
