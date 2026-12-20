/**
 * Geometry for one-eyed constructions: pictures that only exist for a single eye point.
 * Everything here moves matter along lines of sight, so the image from the eye stays exactly the same.
 */
export type P3 = [number, number, number];
export type P2 = [number, number];
export const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: P3): P3 => mul(a, 1 / (Math.hypot(...a) || 1));
export const lerp3 = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export interface Eye { e: P3; r: P3; u: P3; f: P3 }
/** Eye at `e` looking at `target`, with the world up direction. */
export function eyeAt(e: P3, target: P3): Eye { const f = unit(sub(target, e)), r = unit(cross(f, [0, 1, 0])); return { e, r, u: cross(r, f), f }; }
/** Perspective image of p at unit picture distance, and its depth. */
export function project(k: Eye, p: P3): P3 { const d = sub(p, k.e), z = dot(d, k.f); return [dot(d, k.r) / z, dot(d, k.u) / z, z]; }

/**
 * Takes a parallel-projection drawing (u right, v up, w towards the viewer, metres) into the space in front of a real eye.
 * Straight lines stay straight and planes stay plane (it is a projective map), and the image seen from the eye is the drawing itself,
 * whatever the depth factor `k` is. The plane w = 0 stands `D` metres in front of the eye in true size.
 */
export const sightMap = (eye: Eye, D: number, k = 1) => (u: number, v: number, w: number): P3 => {
  const s = 1 / (1 + (k * w) / D);
  return add(eye.e, add(add(mul(eye.r, u * s), mul(eye.u, v * s)), mul(eye.f, D * s)));
};
/**
 * Collineation that slides every point along its line of sight: P goes to E + (P - E) / (c + g.(P - E)).
 * The Ames room and the false perspective of a short colonnade are both of this kind.
 */
export const pull = (e: P3, g: P3, c = 1) => (p: P3): P3 => { const d = sub(p, e); return add(e, mul(d, 1 / (c + dot(g, d)))); };
/** Parameters of `pull` along axis z: depth d0 stays, depth d1 goes to d1Real (depths measured from the eye). */
export function depthPull(d0: number, d1: number, d1Real: number): { g: number; c: number } { const g = (d1 / d1Real - 1) / (d1 - d0); return { g, c: 1 - g * d0 }; }

// ---------------------------------------------------------------- convex solids
export interface Plane { n: P3; d: number }
/** Polygon, counter-clockwise from outside. `tag` names the side it came from; -1 marks a cut. */
export interface Face { p: P3[]; tag: number }
/** Box from corner a to corner b with tags 0..5 = +x -x +y -y +z -z. */
export function boxFaces(a: P3, b: P3): Face[] {
  const q = (i: number): P3 => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]];
  return [[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4], [4, 5, 7, 6], [0, 2, 3, 1]].map((f, tag) => ({ p: f.map(q), tag }));
}
export const corners = (f: Face[]): P3[] => f.flatMap((x) => x.p);
/** Keeps the part of a convex solid where n.p <= d. */
export function clip(solid: Face[], pl: Plane, eps = 1e-9): Face[] {
  const out: Face[] = [], cap: P3[] = [];
  for (const f of solid) {
    const q: P3[] = [], n = f.p.length;
    for (let i = 0; i < n; i++) {
      const a = f.p[i], b = f.p[(i + 1) % n], da = dot(pl.n, a) - pl.d, db = dot(pl.n, b) - pl.d;
      if (da <= eps) { q.push(a); if (da > -eps) cap.push(a); }
      if ((da < -eps && db > eps) || (da > eps && db < -eps)) { const c = lerp3(a, b, da / (da - db)); q.push(c); cap.push(c); }
    }
    if (q.length > 2 && area(q) > 1e-10) out.push({ p: q, tag: f.tag });
  }
  if (!out.length) return [];
  const u: P3[] = []; for (const c of cap) if (!u.some((x) => Math.hypot(...sub(x, c)) < 1e-7)) u.push(c);
  if (u.length > 2) {
    const m = mul(u.reduce(add, [0, 0, 0] as P3), 1 / u.length), n = unit(pl.n), x = unit(sub(u[0], m)), y = cross(n, x), poly = u.map((c) => ({ c, a: Math.atan2(dot(sub(c, m), y), dot(sub(c, m), x)) })).sort((a, b) => a.a - b.a).map((o) => o.c);
    if (area(poly) > 1e-10 && !out.some((f) => Math.abs(Math.abs(dot(normal(f.p), n)) - 1) < 1e-9 && f.p.every((p) => Math.abs(dot(pl.n, p) - pl.d) < 1e-7))) out.push({ p: poly, tag: -1 });
  }
  return out;
}
export function normal(p: P3[]): P3 { let n: P3 = [0, 0, 0]; for (let i = 1; i < p.length - 1; i++) n = add(n, cross(sub(p[i], p[0]), sub(p[i + 1], p[0]))); return unit(n); }
export function area(p: P3[]): number { let n: P3 = [0, 0, 0]; for (let i = 1; i < p.length - 1; i++) n = add(n, cross(sub(p[i], p[0]), sub(p[i + 1], p[0]))); return Math.hypot(...n) / 2; }
/** Signed volume of a closed solid. */
export function volume(s: Face[]): number { let v = 0; for (const f of s) for (let i = 1; i < f.p.length - 1; i++) v += dot(f.p[0], cross(f.p[i], f.p[i + 1])) / 6; return v; }
/** Removes the intersection of half spaces from a convex solid; the result is a set of convex pieces. */
export function carve(solid: Face[], region: Plane[]): Face[][] {
  const pieces: Face[][] = []; let rest = solid;
  for (const k of region) { const o = clip(rest, { n: mul(k.n, -1), d: -k.d }); if (o.length) pieces.push(o); rest = clip(rest, k); if (!rest.length) return [solid]; }
  return Math.abs(volume(rest)) < 1e-9 ? [solid] : pieces;
}
/** Convex hull, counter-clockwise. */
export function hull2(pts: P2[]): P2[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (q: P2[]) => { const h: P2[] = []; for (const p of q) { while (h.length > 1) { const [a, b] = [h[h.length - 2], h[h.length - 1]]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-12) break; h.pop(); } h.push(p); } h.pop(); return h; };
  return [...half(s), ...half(s.reverse())];
}
/** Everything that covers `pts` when seen from the eye: planes through the eye and the outline. `grow` widens the outline (image units). */
export function sightCone(eye: Eye, pts: P3[], grow = 0): Plane[] {
  const h = hull2(pts.map((p) => project(eye, p).slice(0, 2) as P2)), dir = (q: P2): P3 => add(eye.f, add(mul(eye.r, q[0]), mul(eye.u, q[1])));
  return h.map((a, i) => { const b = h[(i + 1) % h.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ox = ((b[1] - a[1]) / l) * grow, oy = (-(b[0] - a[0]) / l) * grow, n = unit(cross(dir([b[0] + ox, b[1] + oy]), dir([a[0] + ox, a[1] + oy]))); const s = mid(h), k = dot(n, dir(s)) > 0 ? mul(n, -1) : n; return { n: k, d: dot(k, eye.e) }; });
}
const mid = (h: P2[]): P2 => [h.reduce((s, q) => s + q[0], 0) / h.length, h.reduce((s, q) => s + q[1], 0) / h.length];
/** The same for a parallel projection along `dir`. */
export function sightPrism(dir: P3, pts: P3[]): Plane[] {
  const f = unit(dir), r = unit(cross(f, Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), u = cross(r, f), h = hull2(pts.map((p) => [dot(p, r), dot(p, u)] as P2)), to = (q: P2) => add(mul(r, q[0]), mul(u, q[1])), m = to(mid(h));
  return h.map((a, i) => { const A = to(a), B = to(h[(i + 1) % h.length]); let n = unit(cross(f, sub(B, A))); if (dot(n, sub(m, A)) > 0) n = mul(n, -1); return { n, d: dot(n, A) }; });
}

// ---------------------------------------------------------------- the impossible triangle
/** Unit cube axes drawn in isometry: x to the right, y to the upper left, z to the lower left, w towards the viewer. */
export function iso(p: P3): P3 { const k = Math.sqrt(2 / 3), c = Math.sqrt(3) / 2; return [k * (p[0] - (p[1] + p[2]) / 2), k * c * (p[1] - p[2]), (p[0] + p[1] + p[2]) / Math.sqrt(3)]; }
export interface TribarFace extends Face { beam: number }
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/**
 * Three square beams of n+1 unit cubes: along x, then y, then z. The end lies sqrt(3) n units nearer than the start on the same line of sight.
 * The end is notched with planes that contain the line of sight, so that the first beam shows through and seems to lie in front.
 */
export function tribar(n: number, notch = true, slices = 4): TribarFace[] {
  const out: TribarFace[] = [], region = sightPrism([1, 1, 1], corners(boxFaces([0.5, -0.5, -0.5], [2.5, 0.5, 0.5]))), m = (n - 1) * slices;
  const put = (a: P3, b: P3, beam: number, skip: number[]) => { const box = boxFaces(a, b), parts = notch && beam === 2 && b[2] > n - 2 ? carve(box, region) : [box]; for (const s of parts) for (const f of s) if (!skip.includes(f.tag)) out.push({ ...f, beam }); };
  const at: ((t: number) => P3)[] = [(t) => [t, 0, 0], (t) => [n, t, 0], (t) => [n, n, t]], axis = [0, 1, 2];
  for (let b = 0; b < 3; b++) {
    const ax = axis[b], slab = (t0: number, t1: number, skip: number[]) => { const c0 = at[b](t0), c1 = at[b](t1), lo: P3 = [c0[0] - 0.5, c0[1] - 0.5, c0[2] - 0.5], hi: P3 = [c1[0] + 0.5, c1[1] + 0.5, c1[2] + 0.5]; lo[ax] = c0[ax]; hi[ax] = c1[ax]; put(lo, hi, b, skip); };
    if (b === 0) slab(-0.5, 0.5, [0]);
    for (let i = 0; i < m; i++) { const t0 = 0.5 + i / slices, t1 = 0.5 + (i + 1) / slices; slab(t0, t1, [2 * ax, 2 * ax + 1]); }
    slab(n - 0.5, n + 0.5, b < 2 ? [2 * ax + 1, 2 * (ax + 1)] : [2 * ax + 1]);
  }
  return out;
}
/** Progress 0..1 along the chain: constant inside corner cubes, smooth along the beams. */
export function tribarRamp(p: P3, beam: number, n: number): number { const t = [p[0], p[1], p[2]][beam]; return (beam + smooth((t - 0.5) / (n - 1))) / 3; }
/** Centre line of the triangle: t in 0..3 (one unit per beam), starting on the first cube. */
export function tribarPath(t: number, n: number): { p: P3; beam: number } { const b = Math.min(2, Math.floor(t)), k = (t - b) * n; return { p: b === 0 ? [k, 0, 0] : b === 1 ? [n, k, 0] : [n, n, k], beam: b }; }

// ---------------------------------------------------------------- the endless staircase
export interface StairPlan { /** Plan position of each step (tread units) and its level (steps). */ steps: { x: number; z: number; i: number; dir: number }[]; /** Displacement after one lap: plan units and steps. */ dx: number; dz: number; n: number; /** Rise of one step, in tread units, that makes the lap vanish for a view elevation. */ rise: number }
/**
 * Staircase of square treads with sides of a, b, a+k, b+k steps. One lap ends (k, N h, k) away from its start, and the rise h is chosen so that
 * this vector points exactly to a viewer who looks down at `elev` from the corner (+x, +z): end and start cover each other.
 * The seam lies just behind the front corner, where the near end hides the far start without any cutting.
 */
export function stairPlan(a: number, b: number, elev: number, k = 1): StairPlan {
  const steps: StairPlan['steps'] = [], N = 2 * a + 2 * b + 2 * k; let x = -1, z = 0, i = 0;
  const go = (dx: number, dz: number, m: number, dir: number) => { for (let j = 0; j < m; j++) { steps.push({ x, z, i: i++, dir }); x += dx; z += dz; } };
  go(-1, 0, a - 1, 0); go(0, -1, b, 1); go(1, 0, a + k, 2); go(0, 1, b + k, 3); go(-1, 0, 1, 0);
  return { steps, dx: k, dz: k, n: N, rise: (k * Math.SQRT2 * Math.tan(elev)) / N };
}
/** Plan axes to the drawing: viewer at 45 degrees above the corner (+x, +z), elevation `elev`. */
export function stairView(p: P3, elev: number): P3 { const c = Math.cos(elev), s = Math.sin(elev), q = Math.SQRT1_2; return [(p[0] - p[2]) * q, p[1] * c - (p[0] + p[2]) * q * s, p[1] * s + (p[0] + p[2]) * q * c]; }
