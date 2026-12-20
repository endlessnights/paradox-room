/** Distance estimates of the solid fractals on the CPU (the shaders use the same formulas) and the measures of the Menger sponge. */
export type P3 = [number, number, number];

/** White and Nylander's bulb: z -> z^n + c, where the angles of spherical coordinates (pole = y) are multiplied by n. */
export function bulb(p: P3, power: number, iterations = 10): number {
  let [x, y, z] = p, dr = 1, r = Math.hypot(x, y, z); if (r > 1.6) return r - 1.3; // far away: distance to a ball that contains it
  for (let i = 0; i < iterations; i++) {
    r = Math.hypot(x, y, z); if (r > 4) break;
    const th = Math.acos(Math.max(-1, Math.min(1, y / Math.max(r, 1e-12)))) * power, ph = Math.atan2(z, x) * power, k = r ** power; dr = power * r ** (power - 1) * dr + 1;
    x = k * Math.sin(th) * Math.cos(ph) + p[0]; y = k * Math.cos(th) + p[1]; z = k * Math.sin(th) * Math.sin(ph) + p[2];
  }
  r = Math.hypot(x, y, z); return r <= 1 ? 0 : (0.5 * Math.log(r) * r) / dr;
}

export interface BoxFolds { scale: number; min: number; fixed: number; fold: number }
/** Tom Lowe's box: fold at the walls, turn inside out near the centre, scale, shift. */
export function mandelbox(p: P3, b: BoxFolds, iterations = 12): number {
  let [x, y, z] = p, dr = 1; const { scale: s, fold: f } = b, m2 = b.min * b.min, f2 = b.fixed * b.fixed, g = (v: number) => (v > f ? 2 * f - v : v < -f ? -2 * f - v : v);
  for (let i = 0; i < iterations; i++) { x = g(x); y = g(y); z = g(z); const r = x * x + y * y + z * z, k = r < m2 ? f2 / m2 : r < f2 ? f2 / r : 1; x = x * k * s + p[0]; y = y * k * s + p[1]; z = z * k * s + p[2]; dr = dr * k * Math.abs(s) + 1; }
  return Math.hypot(x, y, z) / dr;
}
/** Half size of the cube that contains the box, found by marching inwards from outside. */
export function boxExtent(b: BoxFolds, start = 30): number {
  let far = 0.5;
  for (let i = -4; i <= 4; i++) for (let j = 0; j <= 4; j++) { const q: P3 = [start, i / 4, j / 4]; for (let pass = 0; pass < 2; pass++) { q[0] = start; q[1] = (i / 4) * (pass ? far * 0.96 : 1); q[2] = (j / 4) * (pass ? far * 0.96 : 1); for (let n = 0; n < 500; n++) { const e = mandelbox(q, b); if (e < 0.004) { far = Math.max(far, q[0]); break; } q[0] -= e; if (q[0] < far) break; } } }
  return far;
}

/** Distance to the Menger sponge that fills the cube of half size 1; `depth` may be fractional while a generation of holes opens. */
export function menger(p: P3, depth: number): number {
  const q = p.map((v) => Math.abs(v) - 1); let d = Math.min(Math.max(...q), 0) + Math.hypot(...q.map((v) => Math.max(v, 0))), s = 1;
  for (let i = 0; i < depth; i++) {
    const open = Math.min(1, depth - i), [a, b, c] = p.map((v) => { const t = v * s; return 3 * Math.abs(t + 1 - 2 * Math.floor((t + 1) / 2) - 1); }); s *= 3; // place in the cell: 0 in the middle, 3 at its walls
    d = Math.max(d, (open - Math.min(Math.max(a, b), Math.max(b, c), Math.max(c, a))) / s);
  }
  return d;
}
/** Volume and surface of the sponge of unit side after n generations. */
export const spongeVolume = (n: number): number => (20 / 27) ** n;
export const spongeSurface = (n: number): number => 2 * (20 / 9) ** n + 4 * (8 / 9) ** n;
export const spongeCubes = (n: number): number => 20 ** n;
/** Is the small cube (i, j, k) of the 3^n grid part of the sponge? */
export function inSponge(i: number, j: number, k: number, n: number): boolean {
  for (let q = 0; q < n; q++) { if (+(i % 3 === 1) + +(j % 3 === 1) + +(k % 3 === 1) > 1) return false; i = Math.floor(i / 3); j = Math.floor(j / 3); k = Math.floor(k / 3); } return true;
}

export interface Quad { axis: 0 | 1 | 2; side: 1 | -1; at: number; u0: number; u1: number; v0: number; v1: number }
/**
 * Visible faces of the sponge on the grid of 3^n cells, neighbours merged into larger rectangles. `from` cuts away the layers below (y < from).
 * u and v of a face are the two other axes in cyclic order (axis + 1, axis + 2).
 */
export function spongeFaces(n: number, from = 0): Quad[] {
  const S = 3 ** n, solid = (c: number[]) => c[0] >= 0 && c[1] >= from && c[2] >= 0 && c[0] < S && c[1] < S && c[2] < S && inSponge(c[0], c[1], c[2], n), out: Quad[] = [];
  for (const axis of [0, 1, 2] as const) for (const side of [1, -1] as const) for (let w = 0; w < S; w++) for (let v = 0; v < S; v++) {
    let run = -1; const a1 = (axis + 1) % 3, a2 = (axis + 2) % 3;
    for (let u = 0; u <= S; u++) {
      const c = [0, 0, 0]; c[axis] = w; c[a1] = u; c[a2] = v; let face = u < S && solid(c); if (face) { c[axis] += side; face = !solid(c); }
      if (face && run < 0) run = u; if (!face && run >= 0) { out.push({ axis, side, at: side > 0 ? w + 1 : w, u0: run, u1: u, v0: v, v1: v + 1 }); run = -1; }
    }
  }
  const key = (q: Quad, v: number) => `${q.axis},${q.side},${q.at},${q.u0},${q.u1},${v}`, m = new Map(out.map((q) => [key(q, q.v0), q])), res: Quad[] = [];
  for (const q of out) { if (!m.delete(key(q, q.v0))) continue; for (;;) { const k = key(q, q.v1), nx = m.get(k); if (!nx) break; m.delete(k); q.v1 = nx.v1; } res.push(q); }
  return res;
}
