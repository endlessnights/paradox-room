/** Level-set models of triply periodic minimal surfaces; lengths in radians, period 2π. Pure maths. */
export type P3 = [number, number, number];
const { sin, cos } = Math;
export type Maze = 'gyroid' | 'primitive' | 'diamond';
/** Value and gradient. The two labyrinths are f < c and f > c. */
export function field(m: Maze, x: number, y: number, z: number): [number, number, number, number] {
  const sx = sin(x), cx = cos(x), sy = sin(y), cy = cos(y), sz = sin(z), cz = cos(z);
  if (m === 'gyroid') return [sx * cy + sy * cz + sz * cx, cx * cy - sz * sx, cy * cz - sx * sy, cz * cx - sy * sz];
  if (m === 'primitive') return [cx + cy + cz, -sx, -sy, -sz];
  return [sx * sy * sz + sx * cy * cz + cx * sy * cz + cx * cy * sz, cx * sy * sz + cx * cy * cz - sx * sy * cz - sx * cy * sz, sx * cy * sz - sx * sy * cz + cx * cy * cz - cx * sy * sz, sx * sy * cz - sx * cy * sz - cx * sy * sz + cx * cy * cz];
}
/** Share of space with f < c and area of the surface per period cube, in units of the squared period. */
export function census(m: Maze, c: number, n = 40): { share: number; area: number } {
  let s = 0, a = 0; const d = 0.22, h = (2 * Math.PI) / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) { const [f, x, y, z] = field(m, (i + 0.5) * h, (j + 0.5) * h, (k + 0.5) * h); if (f < c) s++; if (Math.abs(f - c) < d) a += Math.hypot(x, y, z) / (2 * d); }
  return { share: s / n ** 3, area: (a * h ** 3) / (4 * Math.PI ** 2) };
}
