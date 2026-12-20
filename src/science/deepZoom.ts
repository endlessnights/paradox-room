/**
 * Deep zoom into the Mandelbrot set. Positions are fixed-point integers with BITS binary digits after
 * the point; pixels follow one precisely known reference orbit and store only their small distance from it
 * (perturbation theory, K. I. Martin 2013). Whenever the true value comes closer to zero than that distance,
 * the pixel starts again at the beginning of the reference (rebasing, Zhuoran 2021), which avoids glitches.
 */
export const BITS = 200n;
export const ONE = 1n << BITS;
const SCALE = 2 ** Number(BITS);
/** Squared bail-out radius; large, so that the smooth iteration count is smooth. */
export const BAIL = 65536;

export const toNum = (a: bigint): number => Number(a) / SCALE;
export const fromNum = (x: number): bigint => BigInt(Math.trunc(x * SCALE));
export const mulF = (a: bigint, b: bigint): bigint => (a * b) >> BITS;
export function parseFixed(s: string): bigint {
  const q = s.trim(), neg = q.startsWith('-'), [i, f = ''] = q.replace(/^[-+]/, '').split('.'), v = (BigInt((i || '0') + f) * ONE) / 10n ** BigInt(f.length);
  return neg ? -v : v;
}
/** Decimal text with `digits` places after the point. */
export function formatFixed(a: bigint, digits: number): string {
  const n = a < 0n ? -a : a, q = (n * 10n ** BigInt(digits) + ONE / 2n) >> BITS, s = q.toString().padStart(digits + 1, '0');
  return `${a < 0n ? '-' : ''}${s.slice(0, s.length - digits)}${digits ? `.${s.slice(-digits)}` : ''}`;
}

/** z(0) = 0, z(1) = c ... until it leaves the bail-out circle or `max` steps are done. Pairs of 64-bit numbers. */
export function referenceOrbit(cx: bigint, cy: bigint, max: number): { z: Float64Array; n: number; escaped: boolean } {
  const z = new Float64Array((max + 2) * 2); let x = 0n, y = 0n, n = 0, escaped = false;
  for (; n <= max; n++) {
    const a = toNum(x), b = toNum(y); z[n * 2] = a; z[n * 2 + 1] = b; if (a * a + b * b > BAIL) { escaped = true; n++; break; }
    const xx = mulF(x, x), yy = mulF(y, y), xy = mulF(x, y); x = xx - yy + cx; y = 2n * xy + cy;
  }
  return { z: z.slice(0, n * 2), n, escaped };
}
export const smooth = (n: number, r2: number): number => n + 1 - Math.log2(0.5 * Math.log2(r2));
/** Iterations of the point c = reference + d, followed as a difference. Same rule as in the shader. Returns the smooth count, or -1 when it stays. `f` can round to 32 bits. */
export function perturb(z: ArrayLike<number>, n: number, dx: number, dy: number, max: number, f: (x: number) => number = (x) => x): number {
  let x = 0, y = 0, m = 0;
  for (let i = 0; i < max; i++) {
    const X = z[m * 2], Y = z[m * 2 + 1], nx = f(f(2 * (X * x - Y * y)) + f(x * x - y * y) + dx), ny = f(f(2 * (X * y + Y * x)) + f(2 * x * y) + dy); x = nx; y = ny; m++;
    const u = f(z[m * 2] + x), v = f(z[m * 2 + 1] + y), r = u * u + v * v; if (r > BAIL) return smooth(i + 1, r);
    if (Math.max(Math.abs(u), Math.abs(v)) < Math.max(Math.abs(x), Math.abs(y)) || m >= n - 1) { x = u; y = v; m = 0; } // compared without squares: those would fall below the smallest 32-bit number
  }
  return -1;
}
/** Ordinary iteration in 64-bit numbers. */
export function direct(cx: number, cy: number, max: number): number {
  let x = 0, y = 0; for (let i = 0; i < max; i++) { const t = x * x - y * y + cx; y = 2 * x * y + cy; x = t; const r = x * x + y * y; if (r > BAIL) return smooth(i + 1, r); } return -1;
}

export interface Reference { x: bigint; y: bigint; z: Float64Array; n: number; escaped: boolean }
/** A reference point in the view (half height r) whose orbit lives at least as long as those of the other sampled points. */
export function findReference(cx: bigint, cy: bigint, r: number, aspect: number, max: number, hint?: { x: bigint; y: bigint }): Reference {
  const start = hint ?? { x: cx, y: cy }; let best: Reference = { ...start, ...referenceOrbit(start.x, start.y, max) };
  if (hint && best.escaped) { const o = referenceOrbit(cx, cy, max); if (o.n > best.n) best = { x: cx, y: cy, ...o }; }
  for (let k = 0; k < 7 && best.escaped; k++) {
    const ox = toNum(cx - best.x), oy = toNum(cy - best.y); let top = best.n, tx = 0, ty = 0, found = false;
    for (let j = 0; j < 19; j++) for (let i = 0; i < 27; i++) {
      const s = k * 0.37, dx = ox + (((i + 0.5 + Math.sin(i * 7.1 + j * 3.3 + s) * 0.4) / 27) * 2 - 1) * r * aspect, dy = oy + (((j + 0.5 + Math.cos(i * 2.7 + j * 5.9 + s) * 0.4) / 19) * 2 - 1) * r;
      const e = perturb(best.z, best.n, dx, dy, max), q = e < 0 ? max + 1 : e; if (q > top + 0.5) { top = q; tx = dx; ty = dy; found = true; }
    }
    if (!found) break; const x = best.x + fromNum(tx), y = best.y + fromNum(ty), o = referenceOrbit(x, y, max); if (o.n <= best.n) break; best = { x, y, ...o };
  }
  return best;
}

/** Period of the smallest component that the disc of radius r around c meets: the disc is iterated until it covers zero. 0 = none found. */
export function ballPeriod(cx: bigint, cy: bigint, r: number, max: number): number {
  const { z, n } = referenceOrbit(cx, cy, max); let ax = 0, ay = 0, e = 0; // derivative dz/dc = (ax, ay)·2^e
  for (let i = 1; i < n; i++) {
    const X = z[(i - 1) * 2], Y = z[(i - 1) * 2 + 1], nx = 2 * (X * ax - Y * ay) + 2 ** -e, ny = 2 * (X * ay + Y * ax); ax = nx; ay = ny; const l = Math.hypot(ax, ay); if (l > 1e100) { ax /= 2 ** 300; ay /= 2 ** 300; e += 300; }
    if (Math.log2(Math.hypot(z[i * 2], z[i * 2 + 1]) + 1e-300) < Math.log2(Math.hypot(ax, ay)) + e + Math.log2(r)) return i;
  }
  return 0;
}
/** Newton's method for the centre of a component of the given period. */
export function nucleus(cx: bigint, cy: bigint, period: number, steps = 40): { x: bigint; y: bigint } {
  let x = cx, y = cy; const far = 16n * ONE; // a start that is too far away leads nowhere: the given point comes back
  for (let s = 0; s < steps; s++) {
    let a = 0n, b = 0n, da = 0n, db = 0n;
    for (let i = 0; i < period; i++) { const na = 2n * (mulF(a, da) - mulF(b, db)) + ONE, nb = 2n * (mulF(a, db) + mulF(b, da)), ta = mulF(a, a) - mulF(b, b) + x; b = 2n * mulF(a, b) + y; a = ta; da = na; db = nb; if (a > far || a < -far || b > far || b < -far) return { x: cx, y: cy }; }
    const q = mulF(da, da) + mulF(db, db); if (q === 0n) break;
    const u = ((mulF(a, da) + mulF(b, db)) << BITS) / q, v = ((mulF(b, da) - mulF(a, db)) << BITS) / q; x -= u; y -= v; if (x > 4n * ONE || x < -4n * ONE || y > 4n * ONE || y < -4n * ONE) return { x: cx, y: cy }; if ((u < 0n ? -u : u) + (v < 0n ? -v : v) < 16n) break;
  }
  return { x, y };
}
/** Points on the edge of the main cardioid (k = 1) or just outside it. */
export const cardioid = (a: number, k = 1): [number, number] => [k * (Math.cos(a) / 2 - Math.cos(2 * a) / 4), k * (Math.sin(a) / 2 - Math.sin(2 * a) / 4)];
