/**
 * Geometric optics in a plane: exact refraction, Fresnel coefficients, total
 * internal reflection, gratings, polarisers and mirrors, traced by splitting
 * every ray at every surface. Lengths in metres, wavelengths in nanometres.
 */
export type Glass = 'water' | 'silica' | 'bk7' | 'sf10' | 'diamond';
/** Sellmeier coefficients [B, C in square micrometres]. Sources: Schott catalogue, Malitson 1965, Daimon and Masumura 2007, Peter 1923. */
const SELLMEIER: Record<Glass, [number, number][]> = {
  water: [[0.5684027565, 0.005101829712], [0.1726177391, 0.01821153936], [0.02086189578, 0.02620722293], [0.1130748688, 10.69792721]],
  silica: [[0.6961663, 0.0684043 ** 2], [0.4079426, 0.1162414 ** 2], [0.8974794, 9.896161 ** 2]],
  bk7: [[1.03961212, 0.00600069867], [0.231792344, 0.0200179144], [1.01046945, 103.560653]],
  sf10: [[1.62153902, 0.0122241457], [0.256287842, 0.0595736775], [1.64447552, 147.468793]],
  diamond: [[0.3306, 0.175 ** 2], [4.3356, 0.106 ** 2]],
};
/** Refractive index of a glass at wavelength `nm`. */
export function indexOf(g: Glass, nm: number): number {
  const l2 = (nm / 1000) ** 2; let n2 = 1;
  for (const [b, c] of SELLMEIER[g]) n2 += (b * l2) / (l2 - c);
  return Math.sqrt(n2);
}
/** Snell: angle behind the surface, or NaN beyond the critical angle. */
export const snell = (n1: number, n2: number, a: number): number => Math.asin((n1 / n2) * Math.sin(a));
export const criticalAngle = (n1: number, n2: number): number => (n1 > n2 ? Math.asin(n2 / n1) : NaN);
export const brewster = (n1: number, n2: number): number => Math.atan2(n2, n1);

/** Fresnel amplitude and power coefficients; `ci` is the cosine of the angle of incidence. */
export function fresnel(n1: number, n2: number, ci: number): { rs: number; rp: number; Rs: number; Rp: number; ct: number; tir: boolean } {
  const s2 = (n1 / n2) ** 2 * (1 - ci * ci);
  if (s2 >= 1) return { rs: 1, rp: 1, Rs: 1, Rp: 1, ct: 0, tir: true };
  const ct = Math.sqrt(1 - s2), rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct), rp = (n2 * ci - n1 * ct) / (n2 * ci + n1 * ct);
  return { rs, rp, Rs: rs * rs, Rp: rp * rp, ct, tir: false };
}
/** Focal length of a lens in air; radii are positive when the centre lies behind the surface. */
export const lensMaker = (n: number, r1: number, r2: number, d = 0): number => 1 / ((n - 1) * (1 / r1 - 1 / r2 + ((n - 1) * d) / (n * r1 * r2)));
/** Prism: smallest deviation for apex angle A, and the angle of incidence that gives it. */
export function prismMinimum(n: number, A: number): { deviation: number; incidence: number } { const i = Math.asin(n * Math.sin(A / 2)); return { deviation: 2 * i - A, incidence: i }; }
/** Direction sine behind a transmission grating, or NaN when the order does not exist. */
export function gratingSine(sinIn: number, order: number, nm: number, linesPerMm: number): number { const s = sinIn + order * nm * 1e-6 * linesPerMm; return Math.abs(s) <= 1 ? s : NaN; }
export const malus = (i0: number, a: number): number => i0 * Math.cos(a) ** 2;

export type SurfaceKind = 'mirror' | 'glass' | 'split' | 'absorb' | 'grating' | 'polar' | 'screen';
export interface Surface {
  kind: SurfaceKind;
  /** Straight piece from a to b; the outward normal lies to the right of the way a to b. */
  a?: [number, number]; b?: [number, number];
  /** Arc: centre, radius, start angle and sweep; `out` = 1 when the outward normal points away from the centre. */
  c?: [number, number]; r?: number; from?: number; sweep?: number; out?: 1 | -1;
  glass?: Glass; lines?: number; axis?: number; id?: number;
}
/** Intensity with linear polarisation as Stokes numbers: q = in-plane minus vertical, u = diagonal. */
export interface Ray { x: number; y: number; dx: number; dy: number; nm: number; i: number; q: number; u: number; n: number; opl: number; src: number; depth: number }
export interface ScreenHit { id: number; s: number; i: number; nm: number; opl: number; src: number; from: number }
export interface TraceOptions {
  /** Weakest ray that is still followed. */
  min?: number; maxDepth?: number; far?: number;
  /** Follow the weak partial reflections at glass surfaces. */
  partial?: boolean;
  segment?: (x1: number, y1: number, x2: number, y2: number, i: number, nm: number, r: Ray) => void;
  hit?: (h: ScreenHit) => void;
  /** Called at glass surfaces: angle of incidence, refraction angle (NaN for total reflection). */
  bend?: (inside: number, outside: number, r: Ray, s: Surface) => void;
}
export const ray = (x: number, y: number, a: number, nm: number, i = 1, src = 0, pol?: number): Ray => ({ x, y, dx: Math.cos(a), dy: Math.sin(a), nm, i, q: pol === undefined ? 0 : i * Math.cos(2 * pol), u: pol === undefined ? 0 : i * Math.sin(2 * pol), n: 1, opl: 0, src, depth: 0 });

/** Moves a surface from component coordinates to the table. */
export function place(s: Surface, x: number, y: number, a: number): Surface {
  const c = Math.cos(a), k = Math.sin(a), m = (p: [number, number]): [number, number] => [x + p[0] * c - p[1] * k, y + p[0] * k + p[1] * c];
  return { ...s, a: s.a && m(s.a), b: s.b && m(s.b), c: s.c && m(s.c), from: s.from === undefined ? undefined : s.from + a };
}
const TAU = Math.PI * 2, EPS = 1e-7;
interface Hit { t: number; s: Surface; nx: number; ny: number; at: number }
function intersect(r: Ray, s: Surface): Hit | null {
  if (s.a && s.b) {
    const ex = s.b[0] - s.a[0], ey = s.b[1] - s.a[1], det = r.dx * ey - r.dy * ex; if (Math.abs(det) < 1e-12) return null;
    const px = s.a[0] - r.x, py = s.a[1] - r.y, t = (px * ey - py * ex) / det, k = (px * r.dy - py * r.dx) / det;
    if (t < EPS || k < 0 || k > 1) return null; const l = Math.hypot(ex, ey); return { t, s, nx: ey / l, ny: -ex / l, at: k };
  }
  const [cx, cy] = s.c!, R = s.r!, ox = r.x - cx, oy = r.y - cy, b = ox * r.dx + oy * r.dy, q = b * b - (ox * ox + oy * oy - R * R); if (q < 0) return null;
  const w = Math.sqrt(q);
  for (const t of [-b - w, -b + w]) {
    if (t < EPS) continue; const hx = (ox + r.dx * t) / R, hy = (oy + r.dy * t) / R; let a = (Math.atan2(hy, hx) - s.from!) % TAU; if (s.sweep! >= 0) { if (a < 0) a += TAU; if (a > s.sweep! + 1e-9) continue; } else { if (a > 0) a -= TAU; if (a < s.sweep! - 1e-9) continue; }
    const o = s.out ?? 1; return { t, s, nx: hx * o, ny: hy * o, at: a / s.sweep! };
  }
  return null;
}
/** Share of the light in each grating order 0, 1, 2 (both sides). */
export const ORDERS: [number, number][] = [[0, 0.3], [1, 0.24], [-1, 0.24], [2, 0.08], [-2, 0.08]];

/** Follows rays through the surfaces. Iterative, so a fibre with a hundred bounces is no problem. */
export function trace(rays: Ray[], surfaces: Surface[], o: TraceOptions = {}): number {
  const min = o.min ?? 0.004, maxDepth = o.maxDepth ?? 120, far = o.far ?? 6, stack = rays.slice().reverse(); let count = 0;
  while (stack.length && count < 20000) {
    const r = stack.pop()!; let h: Hit | null = null; count++;
    for (const s of surfaces) { const k = intersect(r, s); if (k && (!h || k.t < h.t)) h = k; }
    const t = h ? h.t : far, x = r.x + r.dx * t, y = r.y + r.dy * t; o.segment?.(r.x, r.y, x, y, r.i, r.nm, r);
    if (!h || r.depth >= maxDepth) continue;
    const { s } = h, side = r.dx * h.nx + r.dy * h.ny, opl = r.opl + r.n * t, next = { ...r, x, y, opl, depth: r.depth + 1 };
    const mirrored = (): Pick<Ray, 'dx' | 'dy'> => ({ dx: r.dx - 2 * side * h!.nx, dy: r.dy - 2 * side * h!.ny });
    switch (s.kind) {
      case 'absorb': break;
      case 'screen': o.hit?.({ id: s.id ?? 0, s: h.at, i: r.i, nm: r.nm, opl, src: r.src, from: Math.atan2(r.dy, r.dx) }); break;
      case 'mirror': if (side < 0) stack.push({ ...next, ...mirrored(), i: r.i * 0.96, q: r.q * 0.96, u: -r.u * 0.96 }); break;
      case 'split': if (r.i * 0.5 > min) { stack.push({ ...next, i: r.i * 0.5, q: r.q * 0.5, u: r.u * 0.5 }, { ...next, ...mirrored(), i: r.i * 0.5, q: r.q * 0.5, u: -r.u * 0.5 }); } break;
      case 'polar': { const c = Math.cos(2 * s.axis!), k = Math.sin(2 * s.axis!), i = 0.5 * (r.i + r.q * c + r.u * k) * 0.94; if (i > min) stack.push({ ...next, i, q: i * c, u: i * k }); break; }
      case 'grating': {
        const g = Math.sign(side) || 1, nx = h.nx * g, ny = h.ny * g, tx = -ny, ty = nx, sin = r.dx * tx + r.dy * ty;
        for (const [m, e] of ORDERS) { const q = gratingSine(sin, m, r.nm, s.lines!); if (Number.isNaN(q) || r.i * e < min) continue; const c = Math.sqrt(1 - q * q); stack.push({ ...next, dx: nx * c + tx * q, dy: ny * c + ty * q, i: r.i * e, q: r.q * e, u: r.u * e }); } break;
      }
      case 'glass': {
        const ng = indexOf(s.glass!, r.nm), into = side < 0, n1 = into ? 1 : ng, n2 = into ? ng : 1, ci = Math.abs(side), f = fresnel(n1, n2, ci);
        o.bend?.(Math.acos(Math.min(1, ci)), f.tir ? NaN : Math.acos(Math.min(1, f.ct)), r, s);
        const ip = 0.5 * (r.i + r.q), is = 0.5 * (r.i - r.q), put = (p: number, v: number, u: number, d: Pick<Ray, 'dx' | 'dy'>, n: number) => { if (p + v > min) stack.push({ ...next, ...d, i: p + v, q: p - v, u, n }); };
        if (f.tir) { put(ip, is, r.u, mirrored(), n1); break; }
        const e = n1 / n2, k = e * ci - f.ct, g = into ? 1 : -1, d = { dx: e * r.dx + k * h.nx * g, dy: e * r.dy + k * h.ny * g };
        if (o.partial !== false) put(ip * f.Rp, is * f.Rs, r.u * f.rs * f.rp, mirrored(), n1);
        put(ip * (1 - f.Rp), is * (1 - f.Rs), r.u * Math.sqrt((1 - f.Rp) * (1 - f.Rs)), d, n2);
      }
    }
  }
  return count;
}

/** Adds the hits of one wavelength and one source ray as waves when they land on the same spot. Returns intensity per cell. */
export function coherentSum(hits: ScreenHit[], same = 0.012): { s: number; i: number; nm: number; paths: number; delta: number }[] {
  const out: { s: number; i: number; nm: number; paths: number; delta: number }[] = [], left = hits.slice();
  while (left.length) {
    const a = left.shift()!, g = [a]; for (let k = left.length - 1; k >= 0; k--) { const b = left[k]; if (b.src === a.src && b.nm === a.nm && Math.abs(b.s - a.s) < same && Math.abs(b.from - a.from) < 0.02) { g.push(b); left.splice(k, 1); } }
    let re = 0, im = 0; for (const h of g) { const p = ((h.opl - a.opl) / (h.nm * 1e-9)) * TAU, m = Math.sqrt(h.i); re += m * Math.cos(p); im += m * Math.sin(p); }
    out.push({ s: a.s, i: re * re + im * im, nm: a.nm, paths: g.length, delta: g.length > 1 ? g[1].opl - a.opl : 0 });
  }
  return out;
}

// ---- shapes in component coordinates (optical axis = +x) -------------------
const seg = (kind: SurfaceKind, a: [number, number], b: [number, number], x: Partial<Surface> = {}): Surface => ({ kind, a, b, ...x });
/** Lens from two arcs. `f` is the focal length at the sodium line, negative for a diverging lens; `h` half the height, `e` the thinnest part. */
export function lensShape(f: number, h: number, e: number, glass: Glass): { surfaces: Surface[]; outline: [number, number][]; radius: number; thick: number } {
  const n = indexOf(glass, 587.6); let R = Math.max(h * 1.04, 2 * (n - 1) * Math.abs(f)), d = e;
  for (let k = 0; k < 12; k++) { const sag = R - Math.sqrt(R * R - h * h); d = f > 0 ? e + 2 * sag : e; const now = f > 0 ? lensMaker(n, R, -R, d) : -lensMaker(n, -R, R, d); R = Math.max(h * 1.04, (R * Math.abs(f)) / Math.abs(now)); }
  const sag = R - Math.sqrt(R * R - h * h), a = Math.asin(h / R), out: [number, number][] = [], N = 20, surfaces: Surface[] = [];
  if (f > 0) {
    d = e + 2 * sag; const c = R - d / 2;
    surfaces.push({ kind: 'glass', glass, c: [-c, 0], r: R, from: -a, sweep: 2 * a, out: 1 }, { kind: 'glass', glass, c: [c, 0], r: R, from: Math.PI - a, sweep: 2 * a, out: 1 }, seg('absorb', [e / 2, h], [-e / 2, h]), seg('absorb', [-e / 2, -h], [e / 2, -h]));
    for (let i = 0; i <= N; i++) { const q = -a + (2 * a * i) / N; out.push([-c + R * Math.cos(q), R * Math.sin(q)]); } for (let i = 0; i <= N; i++) { const q = -a + (2 * a * i) / N; out.push([c - R * Math.cos(q), -R * Math.sin(q)]); }
  } else {
    const c = R + e / 2, w = e / 2 + sag;
    surfaces.push({ kind: 'glass', glass, c: [c, 0], r: R, from: Math.PI - a, sweep: 2 * a, out: -1 }, { kind: 'glass', glass, c: [-c, 0], r: R, from: -a, sweep: 2 * a, out: -1 }, seg('absorb', [w, h], [-w, h]), seg('absorb', [-w, -h], [w, -h]));
    for (let i = 0; i <= N; i++) { const q = -a + (2 * a * i) / N; out.push([c - R * Math.cos(q), R * Math.sin(q)]); } for (let i = 0; i <= N; i++) { const q = a - (2 * a * i) / N; out.push([-c + R * Math.cos(q), R * Math.sin(q)]); }
  }
  return { surfaces, outline: out, radius: R, thick: d };
}
/** Closed glass polygon, corners counter-clockwise. */
export const polygon = (p: [number, number][], glass: Glass): Surface[] => p.map((a, i) => seg('glass', a, p[(i + 1) % p.length], { glass }));
/** Equilateral prism, apex towards -y, centre of mass at the origin. */
export const prismOutline = (side: number): [number, number][] => [[0, -side / Math.sqrt(3)], [side / 2, side / (2 * Math.sqrt(3))], [-side / 2, side / (2 * Math.sqrt(3))]];
/** Half disc: round side towards -x, flat face at x = 0. */
export function halfDisc(r: number, glass: Glass): { surfaces: Surface[]; outline: [number, number][] } {
  const outline: [number, number][] = []; for (let i = 0; i <= 40; i++) { const a = Math.PI / 2 + (i / 40) * Math.PI; outline.push([r * Math.cos(a), r * Math.sin(a)]); }
  return { surfaces: [{ kind: 'glass', glass, c: [0, 0], r, from: Math.PI / 2, sweep: Math.PI, out: 1 }, seg('glass', [0, -r], [0, r], { glass })], outline };
}
/** Glass rod that follows straight pieces and arcs: list of [length, turn]; turn = 0 goes straight, otherwise the arc turns by that angle. */
export function rod(path: [number, number][], half: number, glass: Glass): { surfaces: Surface[]; centre: [number, number][]; outline: [number, number][]; end: [number, number, number] } {
  let x = 0, y = 0, a = 0; const S: Surface[] = [], centre: [number, number][] = [[0, 0]], L: [number, number][] = [[0, half]], R: [number, number][] = [[0, -half]];
  const add = () => { centre.push([x, y]); L.push([x - Math.sin(a) * half, y + Math.cos(a) * half]); R.push([x + Math.sin(a) * half, y - Math.cos(a) * half]); };
  for (const [len, turn] of path) {
    if (!turn) { const l = L[L.length - 1], r = R[R.length - 1]; x += Math.cos(a) * len; y += Math.sin(a) * len; add(); S.push(seg('glass', L[L.length - 1], l, { glass }), seg('glass', r, R[R.length - 1], { glass })); continue; }
    const rad = len / Math.abs(turn), g = Math.sign(turn), cx = x - Math.sin(a) * rad * g, cy = y + Math.cos(a) * rad * g, from = a - (g * Math.PI) / 2, a0 = a, m = Math.ceil(Math.abs(turn) * 24);
    S.push({ kind: 'glass', glass, c: [cx, cy], r: rad - half, from, sweep: turn, out: -1 }, { kind: 'glass', glass, c: [cx, cy], r: rad + half, from, sweep: turn, out: 1 });
    for (let i = 1; i <= m; i++) { a = a0 + (turn * i) / m; x = cx + Math.sin(a) * rad * g; y = cy - Math.cos(a) * rad * g; add(); }
  }
  S.push(seg('glass', L[0], R[0], { glass }), seg('glass', R[R.length - 1], L[L.length - 1], { glass }));
  return { surfaces: S, centre, outline: [...R, ...L.slice().reverse()], end: [x, y, a] };
}
