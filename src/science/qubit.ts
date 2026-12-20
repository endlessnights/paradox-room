/** One quantum bit as a Bloch vector (length 1: pure state, shorter: mixture) and as a 2 x 2 density matrix. */
export type Vec = [number, number, number];
export type Gate = 'X' | 'Y' | 'Z' | 'H' | 'S' | 'T';
const R2 = Math.SQRT1_2;
/** Every one-qubit gate is a turn of the sphere: axis and angle. */
export const GATES: Record<Gate, { axis: Vec; angle: number }> = { X: { axis: [1, 0, 0], angle: Math.PI }, Y: { axis: [0, 1, 0], angle: Math.PI }, Z: { axis: [0, 0, 1], angle: Math.PI }, H: { axis: [R2, 0, R2], angle: Math.PI }, S: { axis: [0, 0, 1], angle: Math.PI / 2 }, T: { axis: [0, 0, 1], angle: Math.PI / 4 } };
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: Vec): number => Math.hypot(a[0], a[1], a[2]);
export const fromAngles = (theta: number, phi: number): Vec => [Math.sin(theta) * Math.cos(phi), Math.sin(theta) * Math.sin(phi), Math.cos(theta)];
/** Right-handed rotation about a unit axis. */
export function rotate(v: Vec, n: Vec, a: number): Vec { const c = Math.cos(a), s = Math.sin(a), k = dot(v, n) * (1 - c), x = cross(n, v); return [v[0] * c + x[0] * s + n[0] * k, v[1] * c + x[1] * s + n[1] * k, v[2] * c + x[2] * s + n[2] * k]; }
export const apply = (v: Vec, g: Gate): Vec => rotate(v, GATES[g].axis, GATES[g].angle);
/** Probability of the answer "+" when measured along n. */
export const plus = (v: Vec, n: Vec): number => Math.min(1, Math.max(0, (1 + dot(v, n)) / 2));
/** Ideal measurement: the state becomes the pole that was found. */
export function measure(v: Vec, n: Vec, rnd: () => number = Math.random): { up: boolean; after: Vec } { const up = rnd() < plus(v, n); return { up, after: up ? [...n] : [-n[0], -n[1], -n[2]] }; }
/** Loss of phase: the part across the z axis shrinks with time constant T2. */
export function dephase(v: Vec, dt: number, T2: number): Vec { const k = T2 > 0 ? Math.exp(-dt / T2) : 1; return [v[0] * k, v[1] * k, v[2]]; }
/** Density matrix [rho00, Re rho01, Im rho01, rho11]. */
export const density = (v: Vec): [number, number, number, number] => [(1 + v[2]) / 2, v[0] / 2, -v[1] / 2, (1 - v[2]) / 2];
/** Entropy in bits: 0 for a pure state, 1 for a fair coin. */
export function entropy(v: Vec): number { const r = Math.min(1, len(v)), f = (p: number) => (p > 1e-12 ? -p * Math.log2(p) : 0); return f((1 + r) / 2) + f((1 - r) / 2); }
