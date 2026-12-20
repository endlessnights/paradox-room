/** Two-beam interference: what a Michelson interferometer shows for a given path difference. Lengths in micrometres. */
export type Source = 'red' | 'green' | 'sodium' | 'white';
/** Sodium D lines in vacuum-near air values, micrometres, with relative strength. */
export const SODIUM: [number, number][] = [[0.588995, 2 / 3], [0.589592, 1 / 3]];
export const LASER: Record<'red' | 'green', number> = { red: 0.6328, green: 0.532 };
/** Path difference for a ray at angle `a` (small) when the mirrors are `d` apart. */
export const pathDifference = (d: number, a: number): number => 2 * d * Math.cos(a);
/** Intensity 0..1 of one line of wavelength `l`. */
export const lineIntensity = (delta: number, l: number, visibility = 1): number => 0.5 + 0.5 * visibility * Math.cos((2 * Math.PI * delta) / l);
/** Distance the mirror travels between two washed-out places of a doublet. */
export const beatDistance = (l1: number, l2: number): number => (l1 * l2) / (2 * Math.abs(l1 - l2));
/** Extra path in a gas cell of length `cm` centimetres at `bar` (air, 15 degrees), light passes twice. */
export const gasPath = (cm: number, bar: number): number => 2 * cm * 1e4 * 2.77e-4 * bar;
/** Waves across a beam of `mm` millimetres when a mirror is tilted by `arcsec`. */
export const tiltPath = (mm: number, arcsec: number): number => 2 * mm * 1e3 * ((arcsec / 3600) * Math.PI) / 180;
/** Eye-weighted white light between 0.40 and 0.69 micrometres. */
export function whiteIntensity(delta: number): number { let s = 0, w = 0; for (let l = 0.4; l <= 0.69; l += 0.0025) { const e = Math.exp(-0.5 * ((l - 0.555) / 0.043) ** 2); s += e * lineIntensity(delta, l); w += e; } return s / w; }
export function intensity(src: Source, delta: number): number {
  if (src === 'white') return whiteIntensity(delta); if (src === 'sodium') return SODIUM.reduce((s, [l, w]) => s + w * lineIntensity(delta, l), 0); return lineIntensity(delta, LASER[src]);
}
