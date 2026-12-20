/** Pendulum of a given length on a turning planet, small swings, horizontal coordinates x east, y north. No three.js here. */
export interface Bob { x: number; y: number; vx: number; vy: number }
export const DAY = 86164.1;
/** Rate at which the plane of swing turns, seen from the ground; negative = clockwise (northern half). */
export const turnRate = (latitudeDeg: number, speedUp = 1): number => (-2 * Math.PI * speedUp * Math.sin((latitudeDeg * Math.PI) / 180)) / DAY;
/** Hours for one full turn of the plane, Infinity on the equator. */
export const turnHours = (latitudeDeg: number): number => { const s = Math.abs(Math.sin((latitudeDeg * Math.PI) / 180)); return s < 1e-9 ? Infinity : DAY / 3600 / s; };
/**
 * Exact step: in a frame that turns with the rate `w` the bob is an ordinary two-dimensional oscillator
 * of frequency sqrt(w0² + w²), so the motion can be written down without a numerical method.
 */
export function step(b: Bob, w0: number, w: number, damping: number, dt: number): Bob {
  const W = Math.sqrt(w0 * w0 + w * w), c = Math.cos(W * dt), s = Math.sin(W * dt), k = Math.exp(-damping * dt);
  const ux = b.vx + w * b.y, uy = b.vy - w * b.x; // velocity seen from the frame that does not turn
  const X = (b.x * c + (ux / W) * s) * k, Y = (b.y * c + (uy / W) * s) * k, U = (-b.x * W * s + ux * c) * k, V = (-b.y * W * s + uy * c) * k;
  const a = w * dt, ca = Math.cos(a), sa = Math.sin(a), x = X * ca - Y * sa, y = X * sa + Y * ca, p = U * ca - V * sa, q = U * sa + V * ca;
  return { x, y, vx: p - w * y, vy: q + w * x };
}
/** Direction of the swing (long axis of the ellipse), 0..π. */
export function plane(b: Bob, w0: number): number { const ux = b.vx / w0, uy = b.vy / w0, A = b.x * b.x + ux * ux, B = b.y * b.y + uy * uy, C = b.x * b.y + ux * uy, a = 0.5 * Math.atan2(2 * C, A - B); return a < 0 ? a + Math.PI : a; }
/** The swing seen after the floor has turned: the plane of the pendulum by `angle` further. */
export function turned(b: Bob, angle: number): Bob { const c = Math.cos(angle), s = Math.sin(angle); return { x: b.x * c - b.y * s, y: b.x * s + b.y * c, vx: b.vx * c - b.vy * s, vy: b.vx * s + b.vy * c }; }
export const amplitude = (b: Bob, w0: number): number => { const ux = b.vx / w0, uy = b.vy / w0, s = b.x ** 2 + b.y ** 2 + ux ** 2 + uy ** 2, d = b.x * uy - b.y * ux; return Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * d * d))) / 2); };
/**
 * The drive that keeps a real Foucault pendulum going (an electromagnet under the floor). In this model it pulls the size of the swing
 * towards `target` at `rate` per second; below `floor` it stays off, and below `weak` it pushes as if the swing had that size.
 */
export interface Drive { target: number; rate: number; floor: number; weak: number }
/** One small step of the drive: every coordinate is scaled alike, so shape and phase of the swing are kept. */
export function drive(b: Bob, w0: number, d: Drive, h: number): Bob { const A = amplitude(b, w0); if (A <= d.floor) return b; const f = 1 + (d.target / Math.max(A, d.weak) - 1) * h * d.rate; return { x: b.x * f, y: b.y * f, vx: b.vx * f, vy: b.vy * f }; }
/**
 * Size of the swing after `t` seconds, starting from `A0`, with damping `damping` and the drive `d` (none: plain decay). Closed form of
 * dA/dt = −damping·A + rate·(target − A), or of exponential growth while the swing is smaller than `weak`.
 */
export function envelope(A0: number, t: number, damping: number, d?: Drive | null): number {
  if (!d || A0 <= d.floor || t <= 0) return A0 * Math.exp(-damping * Math.max(0, t));
  let A = A0, left = t; const grow = d.rate * (d.target / d.weak - 1) - damping;
  if (A < d.weak) { if (grow <= 0) return A * Math.exp(grow * left); const t1 = Math.log(d.weak / A) / grow; if (t1 >= left) return A * Math.exp(grow * left); A = d.weak; left -= t1; }
  const k = d.rate + damping, Ainf = (d.rate * d.target) / k; return Ainf + (A - Ainf) * Math.exp(-k * left);
}
/**
 * The whole state `t` seconds later in one go: phase and position of the swing, its velocity, the turn of the plane and the change of
 * its size by damping and drive. The motion without damping is exact for any t; damping and drive only scale it.
 */
export function advance(b: Bob, w0: number, w: number, damping: number, t: number, d?: Drive | null): Bob {
  const free = step(b, w0, w, 0, t), A0 = size(b, w0, w); if (A0 < 1e-12) return free; const f = envelope(A0, t, damping, d) / A0; return { x: free.x * f, y: free.y * f, vx: free.vx * f, vy: free.vy * f };
}
/**
 * Size of the swing measured from the stars: the long half-axis of the ellipse the bob draws in the frame that does not turn. Unlike
 * `amplitude` it does not wobble as the floor turns, so jumps of any length add up exactly; for a bob let go from rest the two agree.
 */
export function size(b: Bob, w0: number, w: number): number { const W = Math.sqrt(w0 * w0 + w * w); return amplitude({ x: b.x, y: b.y, vx: (b.vx + w * b.y) * (w0 / W), vy: (b.vy - w * b.x) * (w0 / W) }, w0); }
/** First moment within [0, t] at which the envelope crosses `level`, or null. The envelope is monotonic, so bisection is enough. */
export function crossing(A0: number, t: number, damping: number, d: Drive | null | undefined, level: number): number | null {
  const s = Math.sign(A0 - level), e = envelope(A0, t, damping, d); if (s === 0) return 0; if (Math.sign(e - level) === s) return null; let a = 0, c = t; for (let i = 0; i < 60; i++) { const m = (a + c) / 2; if (Math.sign(envelope(A0, m, damping, d) - level) === s) a = m; else c = m; } return (a + c) / 2;
}

