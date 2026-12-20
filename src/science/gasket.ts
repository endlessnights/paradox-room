/** Apollonian packings of circles and spheres from curvatures (Descartes 1643, Soddy 1936). An enclosing circle has a negative curvature. */

/** Curvature k and centre times curvature: all three follow the same linear rule, so whole numbers stay exact. `home` = the large gap it grew in. */
export interface Circle { k: number; x: number; y: number; depth: number; home: number }
/** Four mutually tangent circles, the first one around the others. Descartes: (Σk)² = 2·Σk². */
export function root(k0: number, k1: number, k2: number): Circle[] {
  const s = k0 + k1 + k2, d = 2 * Math.sqrt(Math.max(0, k0 * k1 + k1 * k2 + k2 * k0)), k3 = s - d, R = -1 / k0, r1 = 1 / k1, r2 = 1 / k2, d1 = R - r1, d2 = R - r2;
  const x1 = -d1, cosA = (d1 * d1 + d2 * d2 - (r1 + r2) ** 2) / (2 * d1 * d2 || 1), root0 = (v: number) => (v < 1e-12 ? 0 : Math.sqrt(v)), x2 = -cosA * d2, y2 = d2 * root0(1 - cosA * cosA);
  const at = (k: number, sign: number): [number, number] => { const r = 1 / k, d3 = R - r, e1 = r + r1, X = d1 > 1e-12 ? -(d3 * d3 + d1 * d1 - e1 * e1) / (2 * d1) : 0; return [X, sign * root0(d3 * d3 - X * X)]; };
  const miss = (p: [number, number]) => Math.abs(Math.hypot(p[0] - x2, p[1] - y2) - (1 / k3 + r2)), p = at(k3, 1), q = at(k3, -1), c3 = miss(p) < miss(q) - 1e-9 ? p : q;
  return [{ k: k0, x: 0, y: 0, depth: 0, home: 0 }, { k: k1, x: k1 * x1, y: 0, depth: 0, home: 1 }, { k: k2, x: k2 * x2, y: k2 * y2, depth: 0, home: 2 }, { k: k3, x: k3 * c3[0], y: k3 * c3[1], depth: 0, home: 3 }];
}
/** Zero for four mutually tangent circles. */
export const descartes = (a: number, b: number, c: number, d: number): number => (a + b + c + d) ** 2 - 2 * (a * a + b * b + c * c + d * d);
/** The other circle that touches a, b and c, given one that already does. */
export const other = (a: Circle, b: Circle, c: Circle, d: Circle, depth: number, home: number): Circle => ({ k: 2 * (a.k + b.k + c.k) - d.k, x: 2 * (a.x + b.x + c.x) - d.x, y: 2 * (a.y + b.y + c.y) - d.y, depth, home });

/** Centre and half size of what is visible, and the smallest radius worth drawing. */
export interface Window2 { x: number; y: number; w: number; h: number; min: number }
const touch = (a: Circle, b: Circle): [number, number] => [(a.x + b.x) / (a.k + b.k), (a.y + b.y) / (a.k + b.k)];
/** Circle through the three points of contact. Everything that will ever grow in the gap between a, b and c lies inside it. */
function hull(a: Circle, b: Circle, c: Circle): [number, number, number] {
  const p = touch(a, b), q = touch(b, c), s = touch(c, a), P = p[0] - s[0], Q = p[1] - s[1], U = q[0] - s[0], V = q[1] - s[1], D = 2 * (P * V - Q * U), A = P * P + Q * Q, B = U * U + V * V, X = (V * A - Q * B) / D, Y = (P * B - U * A) / D, h = Math.hypot(X, Y);
  return Number.isFinite(h) && h < 4 ? [s[0] + X, s[1] + Y, h * 1.0001] : [s[0], s[1], 1e3];
}
/**
 * All circles of the packing that meet the window and have a radius above `min`, at most `limit`, early generations first.
 * Near a point of contact the circles shrink only like 1/n², so the long chains there are skipped with the closed formula
 * c(n) = c(0) + n·(c(1) - c(0) - s) + n²·s, where s = a + b.
 */
export function gasket(r: Circle[], win: Window2, maxDepth: number, limit: number): Circle[] {
  const out: Circle[] = [...r], queue: [Circle, Circle, Circle, Circle, number][] = [[r[1], r[2], r[3], r[0], 1], [r[0], r[2], r[3], r[1], 1], [r[0], r[1], r[3], r[2], 1], [r[0], r[1], r[2], r[3], 1]];
  const apart = (h: [number, number, number]) => Math.max(Math.abs(h[0] - win.x) - win.w, 0) ** 2 + Math.max(Math.abs(h[1] - win.y) - win.h, 0) ** 2 > h[2] * h[2];
  const push = (a: Circle, b: Circle, c: Circle, d: Circle, n: number): void => {
    const s = { k: a.k + b.k, x: a.x + b.x, y: a.y + b.y }, at = (m: number): Circle => ({ k: d.k + m * (c.k - d.k - s.k) + m * m * s.k, x: d.x + m * (c.x - d.x - s.x) + m * m * s.x, y: d.y + m * (c.y - d.y - s.y) + m * m * s.y, depth: n - 1 + m - 1, home: c.home });
    // still on the way: the window meets the rest of the chain, but neither circle m nor the gaps beside it
    const fits = (m: number) => { if (n + m - 1 > maxDepth) return false; const e = at(m), f = at(m - 1); return apart([e.x / e.k, e.y / e.k, 1 / e.k]) && apart(hull(b, f, e)) && apart(hull(a, f, e)) && !apart(hull(a, b, e)); };
    if (fits(4)) { let lo = 4, hi = 8; while (hi < 1e9 && fits(hi)) { lo = hi; hi *= 2; } while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (fits(m)) lo = m; else hi = m; } const e = at(lo); if (1 / e.k > win.min) out.push(e); queue.push([a, b, e, at(lo - 1), n + lo - 1]); } else queue.push([a, b, c, d, n]);
  };
  for (let i = 0; i < queue.length && out.length < limit; i++) {
    const [a, b, c, d, n] = queue[i]; queue[i] = null as never; if (n > maxDepth) continue; const e = other(a, b, c, d, n, n === 1 ? i : d.home === c.home || n > 2 ? c.home : d.home); if (!(1 / e.k > win.min) || apart(hull(a, b, c))) continue;
    out.push(e); push(b, c, e, a, n + 1); push(a, c, e, b, n + 1); push(a, b, e, c, n + 1);
  }
  return out;
}

export interface Ball { k: number; x: number; y: number; z: number; depth: number; home: number }
/** Five mutually tangent spheres with curvatures -1, 2, 2, 3, 3. In space: (Σk)² = 3·Σk². */
export function root3(): Ball[] {
  return [{ k: -1, x: 0, y: 0, z: 0, depth: 0, home: 0 }, { k: 2, x: 1, y: 0, z: 0, depth: 0, home: 1 }, { k: 2, x: -1, y: 0, z: 0, depth: 0, home: 1 }, { k: 3, x: 0, y: 2, z: 0, depth: 0, home: 2 }, { k: 3, x: 0, y: 1, z: Math.sqrt(3), depth: 0, home: 2 }];
}
/** Zero for five mutually tangent spheres. */
export const soddy = (k: number[]): number => k.reduce((a, b) => a + b, 0) ** 2 - 3 * k.reduce((a, b) => a + b * b, 0);
/** Packing of spheres above a smallest radius; repeated spheres are dropped. */
export function packing(min: number, maxDepth: number, limit: number): Ball[] {
  const r = root3(), key = (b: Ball) => `${b.k},${Math.round(b.x * 100)},${Math.round(b.y * 100)},${Math.round(b.z * 100)}`, seen = new Set(r.map(key)), out: Ball[] = [...r], done = new Set<string>(); let level: Ball[][] = [r];
  for (let n = 1; n <= maxDepth && level.length; n++) {
    const next: Ball[][] = [];
    for (const s of level) for (let i = 0; i < 5; i++) {
      const o = s.filter((_, j) => j !== i), f = (g: (b: Ball) => number) => o.reduce((a, b) => a + g(b), 0) - g(s[i]), k = Math.round(f((b) => b.k)); if (!(k > s[i].k) || 1 / k < min) continue;
      const e: Ball = { k, x: f((b) => b.x), y: f((b) => b.y), z: f((b) => b.z), depth: n, home: n === 1 ? i : s[i].home }, set = [...o, e], id = set.map(key).sort().join('|'); if (done.has(id)) continue; done.add(id); next.push(set);
      if (!seen.has(key(e))) { seen.add(key(e)); out.push(e); if (out.length >= limit) return out; }
    }
    level = next;
  }
  return out;
}
