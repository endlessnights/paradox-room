/** Kepler orbits, real planets and the N-body problem. Pure maths, no rendering. */
const TAU = Math.PI * 2, D2R = Math.PI / 180;

/** Eccentric anomaly from the mean anomaly (Newton iteration). */
export function kepler(M: number, e: number): number {
  const m = M - TAU * Math.floor((M + Math.PI) / TAU); let E = e > 0.8 ? Math.PI * Math.sign(m || 1) : m + e * Math.sin(m);
  for (let i = 0; i < 40; i++) { const d = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-13) break; }
  return E + (M - m);
}
/** Position in the orbital plane, perihelion along +x. */
export function orbitXY(a: number, e: number, M: number): [number, number] { const E = kepler(M, e); return [a * (Math.cos(E) - e), a * Math.sqrt(1 - e * e) * Math.sin(E)]; }
/** Period in years for a semi-major axis in astronomical units (third law). */
export const periodYears = (a: number): number => a ** 1.5;

export interface Elements { id: string; a: number; e: number; i: number; L: number; peri: number; node: number; rate: number }
/** Mean elements at J2000 and the rate of the mean longitude in degrees per century (E. M. Standish, JPL, valid 1800 to 2050). */
export const PLANETS: Elements[] = [
  { id: 'mercury', a: 0.38709927, e: 0.20563593, i: 7.00497902, L: 252.2503235, peri: 77.45779628, node: 48.33076593, rate: 149472.67411175 },
  { id: 'venus', a: 0.72333566, e: 0.00677672, i: 3.39467605, L: 181.9790995, peri: 131.60246718, node: 76.67984255, rate: 58517.81538729 },
  { id: 'earth', a: 1.00000261, e: 0.01671123, i: 0, L: 100.46457166, peri: 102.93768193, node: 0, rate: 35999.37244981 },
  { id: 'mars', a: 1.52371034, e: 0.0933941, i: 1.84969142, L: -4.55343205, peri: -23.94362959, node: 49.55953891, rate: 19140.30268499 },
  { id: 'jupiter', a: 5.202887, e: 0.04838624, i: 1.30439695, L: 34.39644051, peri: 14.72847983, node: 100.47390909, rate: 3034.74612775 },
  { id: 'saturn', a: 9.53667594, e: 0.05386179, i: 2.48599187, L: 49.95424423, peri: 92.59887831, node: 113.66242448, rate: 1222.49362201 },
];
/** Mean anomaly in radians, `years` counted from 1 January 2000, 12:00. */
export const meanAnomaly = (p: Elements, years: number): number => (p.L - p.peri + (p.rate * years) / 100) * D2R;
/** True heliocentric longitude and distance at that moment. */
export function heliocentric(p: Elements, years: number): { lon: number; r: number; nu: number } {
  const [x, y] = orbitXY(p.a, p.e, meanAnomaly(p, years)), nu = Math.atan2(y, x); return { lon: nu + p.peri * D2R, r: Math.hypot(x, y), nu };
}

// ---- gravitating bodies -----------------------------------------------------------
export interface Body { m: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number }
/** Newtonian gravity of a handful of bodies, fourth-order symplectic steps (Yoshida 1990) of adaptive length. */
export class NBody {
  bodies: Body[] = []; G = 1; /** Merges counted since the last reset. */ merged = 0;
  private ax = new Float64Array(64); private ay = new Float64Array(64); private az = new Float64Array(64);
  onMerge: (kept: number, lost: number) => void = () => {};
  private acc(): void {
    const b = this.bodies, n = b.length; this.ax.fill(0, 0, n); this.ay.fill(0, 0, n); this.az.fill(0, 0, n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const dx = b[j].x - b[i].x, dy = b[j].y - b[i].y, dz = b[j].z - b[i].z, d2 = dx * dx + dy * dy + dz * dz + 1e-12, k = this.G / (d2 * Math.sqrt(d2)); this.ax[i] += k * b[j].m * dx; this.ay[i] += k * b[j].m * dy; this.az[i] += k * b[j].m * dz; this.ax[j] -= k * b[i].m * dx; this.ay[j] -= k * b[i].m * dy; this.az[j] -= k * b[i].m * dz; }
  }
  private drift(h: number): void { for (const b of this.bodies) { b.x += h * b.vx; b.y += h * b.vy; b.z += h * b.vz; } }
  private kick(h: number): void { this.acc(); this.bodies.forEach((b, i) => { b.vx += h * this.ax[i]; b.vy += h * this.ay[i]; b.vz += h * this.az[i]; }); }
  step(h: number): void { const w1 = 1 / (2 - Math.cbrt(2)), w0 = 1 - 2 * w1; this.drift((w1 / 2) * h); this.kick(w1 * h); this.drift(((w0 + w1) / 2) * h); this.kick(w0 * h); this.drift(((w0 + w1) / 2) * h); this.kick(w1 * h); this.drift((w1 / 2) * h); }
  /** Shortest free-fall time of any pair; sets the step. */
  private pace(): number { const b = this.bodies; let t = Infinity; for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) { const d = Math.hypot(b[j].x - b[i].x, b[j].y - b[i].y, b[j].z - b[i].z) + 1e-6; t = Math.min(t, Math.sqrt((d * d * d) / (this.G * (b[i].m + b[j].m) + 1e-12))); } return t; }
  /** Advances by dt; bodies that touch merge and keep their common momentum. */
  advance(dt: number, merge = true, maxSteps = 400): void {
    let left = dt; for (let k = 0; k < maxSteps && left > 1e-12; k++) { const h = Math.min(left, Math.max(0.045 * this.pace(), dt / maxSteps)); this.step(h); left -= h; if (merge) this.merge(); }
  }
  private merge(): void {
    const b = this.bodies;
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
      const p = b[i], q = b[j]; if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > (p.r + q.r) * 0.85) continue;
      const keep = p.m >= q.m ? i : j, lose = keep === i ? j : i, A = b[keep], B = b[lose], m = A.m + B.m;
      for (const c of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) A[c] = (A[c] * A.m + B[c] * B.m) / m; A.r = Math.cbrt(A.r ** 3 + B.r ** 3); A.m = m; this.merged++; this.onMerge(keep, lose); b.splice(lose, 1); j--; if (lose === i) { i--; break; }
    }
  }
  energy(): { kin: number; pot: number; total: number } {
    let kin = 0, pot = 0; const b = this.bodies; for (let i = 0; i < b.length; i++) { const p = b[i]; kin += 0.5 * p.m * (p.vx ** 2 + p.vy ** 2 + p.vz ** 2); for (let j = i + 1; j < b.length; j++) pot -= (this.G * p.m * b[j].m) / Math.hypot(b[j].x - p.x, b[j].y - p.y, b[j].z - p.z); }
    return { kin, pot, total: kin + pot };
  }
  momentum(): [number, number, number] { const s: [number, number, number] = [0, 0, 0]; for (const p of this.bodies) { s[0] += p.m * p.vx; s[1] += p.m * p.vy; s[2] += p.m * p.vz; } return s; }
  spin(): number { let l = 0; for (const p of this.bodies) l += p.m * (p.z * p.vx - p.x * p.vz); return l; }
  /** Moves the origin to the centre of mass and stops its motion. */
  centre(): void { let m = 0; const s = [0, 0, 0, 0, 0, 0], K = ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const; for (const p of this.bodies) { m += p.m; K.forEach((k, i) => (s[i] += p.m * p[k])); } for (const p of this.bodies) K.forEach((k, i) => (p[k] -= s[i] / m)); }
}
