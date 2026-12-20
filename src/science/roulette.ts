/** Curves drawn by gears and by pendulums. Pure maths. */
export type P2 = [number, number];
const { sin, cos, PI, exp } = Math;
export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
export interface Gears { /** Teeth of the fixed ring. */ ring: number; /** Teeth of the rolling wheel. */ wheel: number; /** Wheel inside or outside the ring. */ inner: boolean }
/** Centre distance in teeth units (radius = number of teeth). */
export const centre = (g: Gears): number => (g.inner ? g.ring - g.wheel : g.ring + g.wheel);
/** Angle of the wheel about its own axis when its centre has gone round by t. */
export const wheelAngle = (g: Gears, t: number): number => (g.inner ? -(centre(g) / g.wheel) * t : (centre(g) / g.wheel) * t + PI);
/** Pen at distance d from the centre of the wheel (teeth units). */
export function trochoid(g: Gears, d: number, t: number): P2 { const c = centre(g), a = wheelAngle(g, t); return [c * cos(t) + d * cos(a), c * sin(t) + d * sin(a)]; }
/** Rounds of the wheel's centre until the curve closes, and number of petals. */
export const closure = (g: Gears): { rounds: number; petals: number } => { const k = gcd(g.ring, g.wheel); return { rounds: g.wheel / k, petals: g.ring / k }; };
/** Rounded teeth: outline of a wheel with `n` teeth and pitch radius r, pitch point at angle 0 on the flank centre of a tooth. */
export function gearOutline(n: number, r: number, depth: number, per = 8, flip = false): P2[] {
  const out: P2[] = []; for (let i = 0; i < n * per; i++) { const a = (i / (n * per)) * 2 * PI, w = cos(a * n) * (flip ? -1 : 1), s = Math.tanh(w * 2.2) / Math.tanh(2.2), q = r + depth * 0.5 * s; out.push([q * cos(a), q * sin(a)]); } return out;
}

export interface Swing { f: number; amp: number; phase: number; damp: number }
export const swing = (s: Swing, t: number): number => s.amp * sin(s.f * t + s.phase) * exp(-s.damp * t);
export const INTERVALS: { n: number; m: number; ru: string; en: string }[] = [
  { n: 1, m: 1, ru: 'унисон', en: 'unison' }, { n: 2, m: 1, ru: 'октава', en: 'octave' }, { n: 3, m: 2, ru: 'квинта', en: 'fifth' }, { n: 4, m: 3, ru: 'кварта', en: 'fourth' }, { n: 5, m: 4, ru: 'большая терция', en: 'major third' }, { n: 6, m: 5, ru: 'малая терция', en: 'minor third' }, { n: 5, m: 3, ru: 'большая секста', en: 'major sixth' }, { n: 3, m: 1, ru: 'дуодецима', en: 'twelfth' }, { n: 9, m: 8, ru: 'большая секунда', en: 'major second' },
];
