/**
 * Why nobody sees a cat in two states. Every air molecule that bounces off a body and every photon of heat it sends out
 * carries away a record of where the body is. The superposition is gone as soon as about one record exists.
 */
const KB = 1.380649e-23, AIR = 28.97 * 1.66053907e-27;
export interface Body { id: 'electron' | 'fullerene' | 'dust' | 'cat'; /** radius, m */ r: number; /** Does it glow with heat like a solid? */ warm: boolean }
export const BODIES: Body[] = [{ id: 'electron', r: 5.3e-11, warm: false }, { id: 'fullerene', r: 5e-10, warm: true }, { id: 'dust', r: 5e-6, warm: true }, { id: 'cat', r: 0.15, warm: true }];
/** Molecules that hit the body per second; pressure in pascal. */
export const collisions = (b: Body, pa: number, T: number): number => { const n = pa / (KB * T), v = Math.sqrt((8 * KB * T) / (Math.PI * AIR)); return ((n * v) / 4) * 4 * Math.PI * b.r * b.r; };
/** Photons of heat sent out per second by a black ball; bodies much smaller than the wavelength radiate less. */
export const photons = (b: Body, T: number): number => (b.warm ? 1.5205e15 * T ** 3 * 4 * Math.PI * b.r * b.r * Math.min(1, (2 * Math.PI * b.r * T) / 2.9e-3) : 0);
/** Seconds until the environment holds one record on average. */
export const coherenceTime = (b: Body, pa: number, T: number): number => 1 / Math.max(1e-300, collisions(b, pa, T) + photons(b, T));
/** Share of atoms that have decayed. */
export const decayed = (t: number, half: number): number => 1 - 2 ** (-t / half);
/** Moment of decay of one atom. */
export const decayMoment = (half: number, rnd: () => number = Math.random): number => -half * Math.log2(Math.max(1e-300, 1 - rnd()));
