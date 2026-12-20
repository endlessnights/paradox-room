/** Waves on shallow water and two-source interference. Lengths in metres, times in seconds. */
export const G = 9.81;
/** Speed of long waves over water of depth h. */
export const shallowSpeed = (h: number): number => Math.sqrt(G * Math.max(0, h));
/** Full speed of a water wave of wavelength `l`: gravity, surface tension and depth. */
export function waveSpeed(l: number, h: number, sigma = 0.0728, rho = 998): number { const k = (2 * Math.PI) / l; return Math.sqrt((G / k + (sigma * k) / rho) * Math.tanh(k * h)); }
/** Directions (radians from the perpendicular) where two sources `d` apart, phase shift `phi`, strengthen each other. */
export function maxima(d: number, l: number, phi = 0): number[] { const out: number[] = []; for (let m = -Math.ceil(d / l) - 1; m <= Math.ceil(d / l) + 1; m++) { const s = ((m - phi / (2 * Math.PI)) * l) / d; if (Math.abs(s) <= 1 + 1e-9) out.push(Math.asin(Math.max(-1, Math.min(1, s)))); } return out; }
/** Angle of refraction when the speed changes from c1 to c2; null means total reflection. */
export function refractAngle(a: number, c1: number, c2: number): number | null { const s = (Math.sin(a) * c2) / c1; return Math.abs(s) > 1 ? null : Math.asin(s); }
/**
 * One step of the wave equation in one dimension, the same scheme as on the GPU; `c` = speed * dt / dx.
 * Used by the tests to check speed and stability of the scheme.
 */
export function step1d(now: Float64Array, was: Float64Array, c: number): void { const n = now.length, k = c * c, next = new Float64Array(n); for (let i = 0; i < n; i++) { const a = now[Math.max(0, i - 1)], b = now[Math.min(n - 1, i + 1)]; next[i] = 2 * now[i] - was[i] + k * (a + b - 2 * now[i]); } was.set(now); now.set(next); }
