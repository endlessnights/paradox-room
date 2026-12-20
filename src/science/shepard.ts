/** Shepard's endless scale: octaves sounding together under a fixed loudness bell. No three.js here. */
export const VOICES = 9, LOW = 27.5;
/** Frequencies and loudness of all partials for a position `p` in octaves; the result repeats when p grows by 1. */
export function partials(p: number, width = 1.25): { f: number; a: number; octave: number }[] {
  const s = ((p % 1) + 1) % 1; return Array.from({ length: VOICES }, (_, i) => { const o = i + s, d = (o - (VOICES - 1) / 2 - 0.1) / width; return { f: LOW * 2 ** o, a: Math.exp(-0.5 * d * d), octave: o }; });
}
