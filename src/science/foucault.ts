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
