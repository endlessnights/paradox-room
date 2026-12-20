/** Cylindrical mirror anamorphosis and Voronoi cells. Pure maths; the cylinder stands on the table plane y = 0 with its axis on the y axis. */
import type { P2, P3 } from './perspective';

export interface Bounce { mirror: P3; table: P3 }
/** Follows the sight line from `eye` towards the virtual point `q` inside the mirror: where it meets the glass and where the reflected ray meets the table. */
export function bounce(eye: P3, q: P3, r: number): Bounce | null {
  const dx = q[0] - eye[0], dy = q[1] - eye[1], dz = q[2] - eye[2], a = dx * dx + dz * dz, b = eye[0] * dx + eye[2] * dz, c = eye[0] ** 2 + eye[2] ** 2 - r * r, D = b * b - a * c;
  if (D < 0 || dy > -1e-6) return null;
  const t = (-b - Math.sqrt(D)) / a, m: P3 = [eye[0] + dx * t, eye[1] + dy * t, eye[2] + dz * t], nx = m[0] / r, nz = m[2] / r, k = 2 * (dx * nx + dz * nz), s = -m[1] / dy;
  return { mirror: m, table: [m[0] + (dx - k * nx) * s, 0, m[2] + (dz - k * nz) * s] };
}
/** The same journey backwards: the point of the mirror in which `eye` sees the table point `t`. Solved on the angle of the normal (Alhazen's problem for a convex mirror). */
export function seenIn(eye: P3, t: P3, r: number): P3 {
  const f = (a: number) => { const c = Math.cos(a), s = Math.sin(a), ex = eye[0] - r * c, ez = eye[2] - r * s, tx = t[0] - r * c, tz = t[2] - r * s; return (ez * c - ex * s) / Math.hypot(ex, ez) + (tz * c - tx * s) / Math.hypot(tx, tz); };
  let lo = Math.atan2(eye[2], eye[0]), hi = Math.atan2(t[2], t[0]);
  while (hi - lo > Math.PI) hi -= 2 * Math.PI;
  while (hi - lo < -Math.PI) hi += 2 * Math.PI;
  const s0 = Math.sign(f(lo)) || 1;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (Math.sign(f(m)) === s0) lo = m; else hi = m; }
  const a = (lo + hi) / 2, mx = r * Math.cos(a), mz = r * Math.sin(a), le = Math.hypot(eye[0] - mx, eye[2] - mz), lt = Math.hypot(t[0] - mx, t[2] - mz);
  return [mx, eye[1] + ((t[1] - eye[1]) * le) / (le + lt), mz];
}
/** Voronoi cells of `sites` inside a convex polygon. */
export function voronoi(sites: P2[], outline: P2[]): P2[][] {
  return sites.map((s, i) => {
    let poly = outline;
    sites.forEach((q, j) => {
      if (i === j) return;
      const nx = q[0] - s[0], ny = q[1] - s[1], h = (q[0] ** 2 + q[1] ** 2 - s[0] ** 2 - s[1] ** 2) / 2, out: P2[] = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length], da = a[0] * nx + a[1] * ny - h, db = b[0] * nx + b[1] * ny - h;
        if (da <= 0) out.push(a);
        if (da < 0 !== db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      }
      poly = out;
    });
    return poly;
  });
}
