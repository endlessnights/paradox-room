/** Plane electromagnetic wave along x and the field of a small antenna. */
export interface Jones { y: number; z: number; delta: number }
export const jones = (tilt: number, delta: number): Jones => ({ y: Math.cos(tilt), z: Math.sin(tilt), delta });
/** Electric field (y, z) at phase p = kx - wt. */
export const eField = (j: Jones, p: number): [number, number] => [j.y * Math.cos(p), j.z * Math.cos(p + j.delta)];
/** Mean power picked up by a rod at angle a from the y axis, 0..1 (Malus for a linear wave). */
export const received = (j: Jones, a: number): number => { const c = j.y * Math.cos(a), s = j.z * Math.sin(a); return c * c + s * s + 2 * c * s * Math.cos(j.delta); };
/** Wave behind a grid that passes only the field along angle a: complex amplitude (size, phase lead). */
export function project(j: Jones, a: number): { amp: number; phase: number } { const re = j.y * Math.cos(a) + j.z * Math.sin(a) * Math.cos(j.delta), im = j.z * Math.sin(a) * Math.sin(j.delta); return { amp: Math.hypot(re, im), phase: Math.atan2(im, re) }; }
/** Stream function of the electric field lines of a Hertzian dipole; kr = distance in radians, c = cosine to the antenna, p = kr - wt. */
export const dipoleLines = (kr: number, c: number, p: number): number => (1 - c * c) * (Math.cos(p) / kr + Math.sin(p));
