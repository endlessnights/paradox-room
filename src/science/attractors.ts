/** Three-dimensional autonomous flows with strange attractors, plus tools: RK4 steps and the largest Lyapunov exponent. */
export type Flow = (s: ArrayLike<number>, p: ArrayLike<number>, out: Float64Array) => void;
export interface AttractorDef {
  id: string; name: string; year: number;
  flow: Flow;
  /** Names and default values of the parameters. */
  params: { name: string; value: number; min: number; max: number }[];
  start: [number, number, number];
  /** Integration step that keeps RK4 accurate. */
  dt: number;
  /** Middle and half size of the attractor for the default parameters, used to fit it into a glass column (z is up). */
  center: [number, number, number]; half: [number, number, number];
  /** Model time units per second of exhibit time. */
  pace: number;
  equations: string;
}

export const ATTRACTORS = {
  lorenz: { id: 'lorenz', name: 'Lorenz', year: 1963, start: [1, 1, 20], dt: 0.005, pace: 1, center: [0, 0, 25], half: [20, 27, 25], params: [{ name: 'σ', value: 10, min: 1, max: 20 }, { name: 'ρ', value: 28, min: 0, max: 60 }, { name: 'β', value: 8 / 3, min: 0.5, max: 5 }],
    equations: 'x′ = σ(y − x)\ny′ = x(ρ − z) − y\nz′ = xy − βz', flow: (s, p, o) => { o[0] = p[0] * (s[1] - s[0]); o[1] = s[0] * (p[1] - s[2]) - s[1]; o[2] = s[0] * s[1] - p[2] * s[2]; } },
  rossler: { id: 'rossler', name: 'Rössler', year: 1976, start: [1, 1, 0], dt: 0.02, pace: 4, center: [1, -1.5, 10], half: [11, 10, 12], params: [{ name: 'a', value: 0.2, min: 0.1, max: 0.34 }, { name: 'b', value: 0.2, min: 0.1, max: 1 }, { name: 'c', value: 5.7, min: 2, max: 9 }],
    equations: 'x′ = −y − z\ny′ = x + ay\nz′ = b + z(x − c)', flow: (s, p, o) => { o[0] = -s[1] - s[2]; o[1] = s[0] + p[0] * s[1]; o[2] = p[1] + s[2] * (s[0] - p[2]); } },
  aizawa: { id: 'aizawa', name: 'Aizawa', year: 1982, start: [0.1, 0, 0], dt: 0.01, pace: 2.6, center: [0, 0, 0.65], half: [1.55, 1.55, 1.2], params: [{ name: 'a', value: 0.95, min: 0.8, max: 1 }, { name: 'b', value: 0.7, min: 0.6, max: 0.8 }, { name: 'd', value: 3.5, min: 2.5, max: 4.5 }],
    equations: 'x′ = (z − b)x − dy\ny′ = dx + (z − b)y\nz′ = 0.6 + az − z³/3\n  − (x² + y²)(1 + 0.25z) + 0.1zx³', flow: (s, p, o) => { const [x, y, z] = [s[0], s[1], s[2]]; o[0] = (z - p[1]) * x - p[2] * y; o[1] = p[2] * x + (z - p[1]) * y; o[2] = 0.6 + p[0] * z - (z * z * z) / 3 - (x * x + y * y) * (1 + 0.25 * z) + 0.1 * z * x * x * x; } },
  thomas: { id: 'thomas', name: 'Thomas', year: 1999, start: [1.1, 1.1, -0.01], dt: 0.05, pace: 7, center: [0, 0, 0], half: [4.4, 4.4, 4.4], params: [{ name: 'b', value: 0.208186, min: 0.1, max: 0.33 }],
    equations: 'x′ = sin y − bx\ny′ = sin z − by\nz′ = sin x − bz', flow: (s, p, o) => { o[0] = Math.sin(s[1]) - p[0] * s[0]; o[1] = Math.sin(s[2]) - p[0] * s[1]; o[2] = Math.sin(s[0]) - p[0] * s[2]; } },
  halvorsen: { id: 'halvorsen', name: 'Halvorsen', year: 1997, start: [-1.48, -1.51, 2.04], dt: 0.004, pace: 1.1, center: [-3, -3, -3], half: [10, 10, 10], params: [{ name: 'a', value: 1.89, min: 1.3, max: 2.2 }],
    equations: 'x′ = −ax − 4y − 4z − y²\ny′ = −ay − 4z − 4x − z²\nz′ = −az − 4x − 4y − x²', flow: (s, p, o) => { const [x, y, z] = [s[0], s[1], s[2]], a = p[0]; o[0] = -a * x - 4 * y - 4 * z - y * y; o[1] = -a * y - 4 * z - 4 * x - z * z; o[2] = -a * z - 4 * x - 4 * y - x * x; } },
  chen: { id: 'chen', name: 'Chen', year: 1999, start: [-10, 0, 37], dt: 0.002, pace: 0.7, center: [0, 0, 25], half: [26, 28, 22], params: [{ name: 'a', value: 35, min: 32, max: 42 }, { name: 'b', value: 3, min: 2, max: 4 }, { name: 'c', value: 28, min: 24, max: 29 }],
    equations: 'x′ = a(y − x)\ny′ = (c − a)x − xz + cy\nz′ = xy − bz', flow: (s, p, o) => { o[0] = p[0] * (s[1] - s[0]); o[1] = (p[2] - p[0]) * s[0] - s[0] * s[2] + p[2] * s[1]; o[2] = s[0] * s[1] - p[1] * s[2]; } },
  dadras: { id: 'dadras', name: 'Dadras', year: 2009, start: [1, 1, 1], dt: 0.005, pace: 1.6, center: [0, 0, 0], half: [14, 9, 10], params: [{ name: 'a', value: 3, min: 2, max: 4 }, { name: 'b', value: 2.7, min: 2, max: 3.4 }, { name: 'c', value: 1.7, min: 1.2, max: 2.2 }],
    equations: 'x′ = y − ax + byz\ny′ = cy − xz + z\nz′ = 2xy − 9z', flow: (s, p, o) => { const [x, y, z] = [s[0], s[1], s[2]]; o[0] = y - p[0] * x + p[1] * y * z; o[1] = p[2] * y - x * z + z; o[2] = 2 * x * y - 9 * z; } },
  sprott: { id: 'sprott', name: 'Sprott B', year: 1994, start: [0.1, 0.4, 0.1], dt: 0.02, pace: 3.5, center: [0, 0, 0], half: [6.2, 3.6, 6.2], params: [{ name: 'a', value: 1, min: 0.5, max: 1.6 }],
    equations: 'x′ = ayz\ny′ = x − y\nz′ = 1 − xy', flow: (s, p, o) => { o[0] = p[0] * s[1] * s[2]; o[1] = s[0] - s[1]; o[2] = 1 - s[0] * s[1]; } },
} satisfies Record<string, AttractorDef>;
export type AttractorId = keyof typeof ATTRACTORS;

const k1 = new Float64Array(3), k2 = new Float64Array(3), k3 = new Float64Array(3), k4 = new Float64Array(3), q = new Float64Array(3);
/** One Runge-Kutta step of fourth order, in place. */
export function rk4(f: Flow, s: Float64Array, p: ArrayLike<number>, h: number): void {
  f(s, p, k1); for (let i = 0; i < 3; i++) q[i] = s[i] + 0.5 * h * k1[i];
  f(q, p, k2); for (let i = 0; i < 3; i++) q[i] = s[i] + 0.5 * h * k2[i];
  f(q, p, k3); for (let i = 0; i < 3; i++) q[i] = s[i] + h * k3[i];
  f(q, p, k4); for (let i = 0; i < 3; i++) s[i] += (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
}
/** Largest Lyapunov exponent (per model time unit) by following a close neighbour and pulling it back every few steps. */
export function lyapunov(f: Flow, start: ArrayLike<number>, p: ArrayLike<number>, h: number, steps: number, settle = 2000): number {
  const a = Float64Array.from(start), d0 = 1e-8; for (let i = 0; i < settle; i++) rk4(f, a, p, h);
  const b = Float64Array.from([a[0] + d0, a[1], a[2]]); let sum = 0, n = 0;
  for (let i = 0; i < steps; i += 10) {
    for (let j = 0; j < 10; j++) { rk4(f, a, p, h); rk4(f, b, p, h); }
    const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (!(d > 0) || !Number.isFinite(d)) return d === 0 ? -Infinity : NaN;
    sum += Math.log(d / d0); n += 10; for (let k = 0; k < 3; k++) b[k] = a[k] + ((b[k] - a[k]) * d0) / d;
  }
  return sum / (n * h);
}
/** Long orbit after the transient; xyz triples. Stops early when the orbit escapes. */
export function orbit(d: AttractorDef, p: ArrayLike<number>, count: number, every = 1, settle = 800, out = new Float32Array(count * 3)): { points: Float32Array; n: number } {
  const s = Float64Array.from(d.start), lim = 40 * Math.max(...d.half) + 40; for (let i = 0; i < settle; i++) rk4(d.flow, s, p, d.dt);
  let n = 0; for (; n < count; n++) { for (let j = 0; j < every; j++) rk4(d.flow, s, p, d.dt); if (!(Math.abs(s[0]) + Math.abs(s[1]) + Math.abs(s[2]) < lim)) break; out[n * 3] = s[0]; out[n * 3 + 1] = s[1]; out[n * 3 + 2] = s[2]; }
  return { points: out, n };
}
