/** Special relativity and the Schwarzschild metric. Pure maths, no rendering. Angles in radians, speeds in units of c. */

export const C = 299792458, GM_EARTH = 3.986004418e14, R_EARTH = 6371000, R_EARTH_EQ = 6378137;

// ---- special relativity ---------------------------------------------------
export const gamma = (beta: number): number => 1 / Math.sqrt(1 - beta * beta);
/** Cosine of the angle to the flight direction as the moving observer sees it. `cos` is measured in the rest frame of the stars. */
export const aberrate = (cos: number, beta: number): number => (cos + beta) / (1 + beta * cos);
/** Frequency ratio seen / emitted for a source at rest, direction given in the rest frame of the stars. */
export const doppler = (cos: number, beta: number): number => gamma(beta) * (1 + beta * cos);
/** Same ratio from the direction the traveller sees. */
export const dopplerSeen = (cosSeen: number, beta: number): number => 1 / (gamma(beta) * (1 - beta * cosSeen));
export const addSpeeds = (a: number, b: number): number => (a + b) / (1 + a * b);
/** Lorentz boost of an event: coordinates in a frame that moves with speed beta along x. */
export const boost = (x: number, t: number, beta: number): [number, number] => { const g = gamma(beta); return [g * (x - beta * t), g * (t - beta * x)]; };

// ---- light near a Schwarzschild black hole ----------------------------------
/** Impact parameter that separates capture from escape: 3*sqrt(3)/2 rs. */
export const criticalImpact = (rs: number): number => (3 * Math.sqrt(3) * rs) / 2;
/** Total bending angle of a ray that comes from infinity; Infinity when the hole swallows it. Solves u'' = -u + 1.5 rs u^2. */
export function deflection(b: number, rs: number, h = 0.002): number {
  if (b <= criticalImpact(rs)) return Infinity;
  let u = 0, w = 1 / b, phi = 0; const f = (x: number) => -x + 1.5 * rs * x * x;
  for (let i = 0; i < 4e5; i++) {
    const k1 = w, l1 = f(u), k2 = w + (h / 2) * l1, l2 = f(u + (h / 2) * k1), k3 = w + (h / 2) * l2, l3 = f(u + (h / 2) * k2), k4 = w + h * l3, l4 = f(u + h * k3);
    const un = u + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4), wn = w + (h / 6) * (l1 + 2 * l2 + 2 * l3 + l4);
    if (un < 0) return phi + (h * u) / (u - un) - Math.PI; if (un * rs > 1) return Infinity;
    u = un; w = wn; phi += h;
  }
  return Infinity;
}
export interface PhotonPath { pts: Float64Array; n: number; fate: 'escape' | 'fall' | 'orbit'; turn: number; rMin: number }
/**
 * Path of a ray in the equatorial plane, starting at (x, y) in direction (dx, dy), in Schwarzschild coordinates drawn as
 * polar ones. Null geodesics obey x'' = -1.5 rs h^2 x / r^5 exactly; the starting speed follows from the static observer there.
 */
export function photonPath(x: number, y: number, dx: number, dy: number, rs: number, rOut: number, o: { step?: number; max?: number; out?: PhotonPath } = {}): PhotonPath {
  const max = o.max ?? 900, k = o.step ?? 0.05, p = o.out ?? { pts: new Float64Array(max * 2), n: 0, fate: 'escape', turn: 0, rMin: Infinity };
  let r = Math.hypot(x, y); const l = Math.hypot(dx, dy), f0 = Math.max(1e-6, 1 - rs / r), nr = (x * dx + y * dy) / (r * l), tx = dx / l - (nr * x) / r, ty = dy / l - (nr * y) / r, s = 1 / Math.sqrt(f0);
  let vx = (nr * x) / r + tx * s, vy = (nr * y) / r + ty * s; const L = x * vy - y * vx, q = -1.5 * rs * L * L;
  let n = 0, a = Math.atan2(vy, vx), turn = 0, entered = r < rOut; p.rMin = r; p.fate = 'orbit';
  const A = (px: number, py: number): number => { const d = px * px + py * py; return q / (d * d * Math.sqrt(d)); };
  for (; n < max; ) {
    p.pts[n * 2] = x; p.pts[n * 2 + 1] = y; n++;
    r = Math.hypot(x, y); if (r < p.rMin) p.rMin = r; if (r <= rs * 1.002) { p.fate = 'fall'; break; }
    if (r < rOut) entered = true; else if (entered && x * vx + y * vy > 0) { p.fate = 'escape'; break; }
    const v = Math.hypot(vx, vy), h = (k * r) / v; let a1 = A(x, y); // velocity Verlet with steps proportional to the radius
    const hx = vx + (h / 2) * a1 * x, hy = vy + (h / 2) * a1 * y; x += h * hx; y += h * hy; a1 = A(x, y); vx = hx + (h / 2) * a1 * x; vy = hy + (h / 2) * a1 * y;
    const b = Math.atan2(vy, vx); let d = b - a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; turn += d; a = b;
  }
  p.n = n; p.turn = turn; return p;
}
/** Frequency ratio (seen far away / emitted) of gas on a circular orbit. `bz`: angular momentum of the photon about the disk axis per unit energy. */
export const diskShift = (r: number, rs: number, bz: number): number => Math.sqrt(Math.max(0, 1 - (1.5 * rs) / r)) / (1 - Math.sqrt(rs / (2 * r * r * r)) * bz);
/** Clock rate at rest at radius r, compared with far away. */
export const clockRate = (r: number, rs: number): number => Math.sqrt(Math.max(0, 1 - rs / r));

// ---- curved space -----------------------------------------------------------
/** Flamm's paraboloid outside, the cap of a uniform star inside `R` (pass R = rs for a black hole). */
export function flamm(r: number, rs: number, R: number): number {
  const out = (q: number) => 2 * Math.sqrt(rs * Math.max(0, q - rs)); if (r >= R || R <= rs * 1.0001) return out(r);
  const a = (R * R * R) / rs, cap = (q: number) => -Math.sqrt(a - q * q); return out(R) + cap(r) - cap(R);
}
/** dr/dl: radial coordinate per metre of ruler. */
export const flammSlope = (r: number, rs: number, R: number): number => Math.sqrt(Math.max(0, r >= R ? 1 - rs / r : 1 - (rs * r * r) / (R * R * R)));
/** Straightest line on that surface: one step of length h. State is [r, dl/ds, phi]; J = r^2 dphi/ds is conserved. */
export function flammStep(s: [number, number, number], J: number, rs: number, R: number, h: number): void {
  const d = (r: number, w: number): [number, number, number] => { const k = flammSlope(r, rs, R); return [w * k, (J * J * k) / (r * r * r), J / (r * r)]; };
  const [r, w, p] = s, a = d(r, w), b = d(r + (h / 2) * a[0], w + (h / 2) * a[1]); s[0] = r + h * b[0]; s[1] = w + h * b[1]; s[2] = p + h * b[2];
}
/**
 * Free fall in a uniform field as a straight line. Because 0 = f dt^2 - dh^2 - dtau^2 along the path, it is a geodesic of
 * (dh^2 + dtau^2) / (1 + g h)^2: the hyperbolic plane, where geodesics are circles. Returns the height after proper time tau.
 */
export function fallHeight(h0: number, u0: number, g: number, tau: number): number {
  if (Math.abs(g) < 1e-6) return h0 + u0 * tau;
  const y0 = 1 + g * h0, a = y0 * u0, rho2 = y0 * y0 + a * a, q = rho2 - (g * tau - a) ** 2; return q <= 0 ? -1 / g : (Math.sqrt(q) - 1) / g;
}

// ---- gravitational lens -------------------------------------------------------
/** Point lens: the two image positions for a source at distance `beta` from the lens, all in the same angular unit. */
export const lensImages = (beta: number, thetaE: number): [number, number] => { const q = Math.sqrt(beta * beta + 4 * thetaE * thetaE); return [(beta + q) / 2, (beta - q) / 2]; };
/** Total brightening of a point source by a point lens, u = beta / thetaE. */
export const lensGain = (u: number): number => (u * u + 2) / (Math.max(u, 1e-6) * Math.sqrt(u * u + 4));

export type LensModel = 'point' | 'halo' | 'oval' | 'pair';
/** Reduced deflection of light passing at (x, y) from the centre of the lens; `E` is the Einstein radius, `q` the flattening or half the distance of a pair. */
export function lensShift(model: LensModel, x: number, y: number, E: number, q: number): [number, number] {
  if (model === 'pair') { const a = lensShift('point', x - q, y, E * Math.SQRT1_2, 0), b = lensShift('point', x + q, y, E * Math.SQRT1_2, 0); return [a[0] + b[0], a[1] + b[1]]; }
  if (model === 'point') { const k = (E * E) / Math.max(1e-9, x * x + y * y); return [k * x, k * y]; }
  const e = model === 'oval' ? q : 0, r = Math.sqrt((1 - e) * x * x + (1 + e) * y * y + 1e-6); return [(E * (1 - e) * x) / r, (E * (1 + e) * y) / r];
}
/** Brightening of a round source of radius `rs` at (sx, sy) by inverse ray shooting: the image area divided by the source area. */
export function shootGain(model: LensModel, sx: number, sy: number, rs: number, E: number, q: number, half: number, n = 240): number {
  let hit = 0; const d = (2 * half) / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = -half + (i + 0.5) * d, y = -half + (j + 0.5) * d, a = lensShift(model, x, y, E, q), u = x - a[0] - sx, v = y - a[1] - sy; if (u * u + v * v < rs * rs) hit++; }
  return (hit * d * d) / (Math.PI * rs * rs);
}

// ---- clocks around the Earth ----------------------------------------------------
/** Gain of a clock on a circular orbit over one on the ground, microseconds per day. */
export function orbitClock(altitude: number): { speed: number; height: number; total: number; v: number } {
  const r = R_EARTH_EQ + altitude, v = altitude > 0 ? Math.sqrt(GM_EARTH / r) : 0, day = 86400e6, ground = 465.1;
  const speed = -((v * v - ground * ground) / (2 * C * C)) * day, height = (GM_EARTH / (C * C)) * (1 / R_EARTH_EQ - 1 / r) * day;
  return { speed: altitude > 0 ? speed : 0, height, total: (altitude > 0 ? speed : 0) + height, v };
}

// ---- twins ------------------------------------------------------------------------
export interface TripPoint { t: number; x: number; tau: number; v: number }
/**
 * There and back with constant felt acceleration at both ends and around the turning point. Units: years and light years.
 * `ease` 0..1 is the share of the way spent speeding up and slowing down (0 = instant turns).
 */
export function twinTrip(beta: number, distance: number, ease: number, n = 400): { pts: TripPoint[]; T: number; tau: number; accel: number } {
  const b = Math.min(0.9999, Math.max(1e-4, beta)), g = gamma(b), leg = distance, ramp = Math.max(1e-6, Math.min(1, ease)) * (leg / 2), a = (g - 1) / ramp, tr = (g * b) / a, tauR = Math.asinh(g * b) / a, cruise = Math.max(0, leg - 2 * ramp), tc = cruise / b;
  const half = 2 * tr + tc, T = 2 * half, tau = 2 * (2 * tauR + tc / g);
  const at = (t: number): TripPoint => {
    if (t > half) { const q = at(T - t); return { t, x: q.x, tau: tau - q.tau, v: -q.v }; }
    if (t > half / 2) { const q = at(half - t); return { t, x: leg - q.x, tau: tau / 2 - q.tau, v: q.v }; }
    if (t <= tr) { const w = a * t; return { t, x: (Math.sqrt(1 + w * w) - 1) / a, tau: Math.asinh(w) / a, v: w / Math.sqrt(1 + w * w) }; }
    return { t, x: ramp + b * (t - tr), tau: tauR + (t - tr) / g, v: b };
  };
  const pts: TripPoint[] = []; for (let i = 0; i <= n; i++) pts.push(at((T * i) / n)); return { pts, T, tau, accel: a };
}
/** Linear interpolation on the sampled trip; `key` is the increasing quantity to search. */
export function tripAt(pts: TripPoint[], key: 't' | 'tau', v: number): TripPoint {
  let a = 0, b = pts.length - 1; if (v <= pts[0][key]) return pts[0]; if (v >= pts[b][key]) return pts[b];
  while (b - a > 1) { const m = (a + b) >> 1; if (pts[m][key] <= v) a = m; else b = m; }
  const p = pts[a], q = pts[b], k = (v - p[key]) / (q[key] - p[key] || 1), m = (x: number, y: number) => x + (y - x) * k; return { t: m(p.t, q.t), x: m(p.x, q.x), tau: m(p.tau, q.tau), v: m(p.v, q.v) };
}
