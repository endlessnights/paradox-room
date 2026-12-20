/** Numbers of fluid mechanics used by the water channel and the convection tank. */
export const reynolds = (speed: number, size: number, nu: number): number => (speed * size) / nu;
export type Regime = 'creeping' | 'twin' | 'street' | 'irregular';
/** What happens behind a round cylinder. */
export const regime = (re: number): Regime => (re < 5 ? 'creeping' : re < 47 ? 'twin' : re < 190 ? 'street' : 'irregular');
/** Strouhal number of the vortex street behind a cylinder (Roshko), zero below the onset. */
export const strouhal = (re: number): number => (re < 47 ? 0 : Math.min(0.212, 0.212 * (1 - 21.2 / re)));
/** Half thickness of a symmetric NACA four-digit wing at x in 0..1 from the nose, for relative thickness t. */
export const naca = (x: number, t: number): number => 5 * t * (0.2969 * Math.sqrt(Math.max(0, x)) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
export function wingOutline(t: number, n = 24): [number, number][] { const o: [number, number][] = []; for (let i = 0; i <= n; i++) { const x = (1 - Math.cos((i / n) * Math.PI)) / 2; o.push([x, naca(x, t)]); } for (let i = n - 1; i > 0; i--) { const x = (1 - Math.cos((i / n) * Math.PI)) / 2; o.push([x, -naca(x, t)]); } return o; }
/** Rayleigh number: push of buoyancy against viscosity and heat conduction. */
export const rayleigh = (g: number, alpha: number, dT: number, h: number, nu: number, kappa: number): number => (g * alpha * dT * h ** 3) / (nu * kappa);
/** Convection between two rigid plates starts above this Rayleigh number, with rolls 2.016 h wide per pair. */
export const RA_CRITICAL = 1707.762;
