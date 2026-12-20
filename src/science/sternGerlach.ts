/** Silver atoms in shaped magnets. Angles in radians about the beam; SI units inside. */
export const MU_B = 9.2740100783e-24, SILVER = 107.8682 * 1.66053907e-27, KB = 1.380649e-23;
/** Probability that spin 1/2 found "+" along one axis is found "+" again along an axis turned by `d`. */
export const again = (d: number): number => Math.cos(d / 2) ** 2;
/** Share of atoms that pass a chain of analysers, each letting "+" through. The oven gives unpolarised atoms. */
export function passed(angles: number[]): number { let p = 1; for (let i = 0; i < angles.length; i++) p *= i ? again(angles[i] - angles[i - 1]) : 0.5; return p; }
/** Speed from an oven slit at temperature T (flux-weighted Maxwell distribution), m/s. */
export function beamSpeed(T: number, rnd: () => number = Math.random): number { return Math.sqrt(((-2 * KB * T) / SILVER) * Math.log(Math.max(1e-300, (1 - rnd()) * (1 - rnd())))); }
/** Shift on a plate `D` behind a magnet of length `l` with gradient `G` (T/m), metres, for a moment of `m` Bohr magnetons along the field. */
export const deflection = (m: number, G: number, l: number, D: number, v: number): number => (m * MU_B * G * l * (l / 2 + D)) / (SILVER * v * v);
/** Component of the moment along the field: a tiny compass needle has any value, spin 1/2 only two. */
export const moment = (classical: boolean, rnd: () => number = Math.random): number => (classical ? 2 * rnd() - 1 : rnd() < 0.5 ? 1 : -1);
