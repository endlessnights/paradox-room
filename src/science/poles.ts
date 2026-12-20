/** Fields of point charges or magnetic poles: `p` holds x, y, z, strength for each. Unit: strength / distance². */
export function poleField(p: ArrayLike<number>, n: number, x: number, y: number, z: number, out: Float64Array, soft = 0): Float64Array { let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const o = i * 4, dx = x - p[o], dy = y - p[o + 1], dz = z - p[o + 2], r2 = dx * dx + dy * dy + dz * dz + soft, k = p[o + 3] / (r2 * Math.sqrt(r2)); a += k * dx; b += k * dy; c += k * dz; } out[0] = a; out[1] = b; out[2] = c; return out; }
export function polePotential(p: ArrayLike<number>, n: number, x: number, y: number, z: number, soft = 0): number { let s = 0; for (let i = 0; i < n; i++) { const o = i * 4; s += p[o + 3] / Math.sqrt((x - p[o]) ** 2 + (y - p[o + 1]) ** 2 + (z - p[o + 2]) ** 2 + soft); } return s; }
/** Follows a field line by the midpoint rule; stops near a pole, outside the box or after `max` points. Writes x, y, z triples, returns their number. */
export function fieldLine(p: ArrayLike<number>, n: number, x: number, y: number, z: number, dir: 1 | -1, step: number, max: number, stop: number, inside: (x: number, y: number, z: number) => boolean, out: Float32Array): number {
  const f = _f; let c = 0; for (; c < max; c++) { out[c * 3] = x; out[c * 3 + 1] = y; out[c * 3 + 2] = z; poleField(p, n, x, y, z, f); let l = (dir * step) / (Math.hypot(f[0], f[1], f[2]) || 1); poleField(p, n, x + (f[0] * l) / 2, y + (f[1] * l) / 2, z + (f[2] * l) / 2, f); l = (dir * step) / (Math.hypot(f[0], f[1], f[2]) || 1); x += f[0] * l; y += f[1] * l; z += f[2] * l; if (!inside(x, y, z)) { c++; break; } let hit = false; if (c > 2) for (let i = 0; i < n && !hit; i++) hit = p[i * 4 + 3] * dir < 0 && (x - p[i * 4]) ** 2 + (y - p[i * 4 + 1]) ** 2 + (z - p[i * 4 + 2]) ** 2 < stop * stop; if (hit) { c++; break; } } return c;
}
const _f = new Float64Array(3);
/** Highest voltage of a ball of radius R in air before the air gives way (3 MV/m), and its capacitance. */
export const ballLimit = (R: number, E = 3e6): number => E * R;
export const ballCapacity = (R: number): number => 4 * Math.PI * 8.854e-12 * R;
/** Voltage that jumps a gap d between two balls of radius R (uniform field corrected for curvature). */
export const gapVoltage = (d: number, R: number, E = 3e6): number => (E * d) / (0.9 * (1 + d / (2 * R)));
