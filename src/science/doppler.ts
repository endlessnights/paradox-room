/** Moving source and listener in still air. Speeds relative to the speed of sound; `cs`, `co` = cosines of the motion with the ray from source to listener. */
export const dopplerRatio = (ms: number, cs: number, mo = 0, co = 0): number => (1 - mo * co) / (1 - ms * cs);
/** Half angle of the Mach cone in radians, NaN below the speed of sound. */
export const machAngle = (m: number): number => (m >= 1 ? Math.asin(1 / m) : NaN);
/**
 * Moments in the past whose sound reaches the point (x, y) now. `h` holds t, x, y of the source, oldest first; c = speed of sound.
 * Each result is an index into the history, with fraction.
 */
export function heard(h: ArrayLike<number>, n: number, t: number, x: number, y: number, c: number, out: number[] = []): number[] {
  out.length = 0; let last = NaN; for (let i = 0; i < n; i++) { const o = i * 3, g = c * (t - h[o]) - Math.hypot(h[o + 1] - x, h[o + 2] - y); if (i && last > 0 !== g > 0) out.push(i - 1 + last / (last - g)); last = g; } return out;
}
