/** A calm classical face as a signed distance function, and its relief sampled on an oval. Unit: about the height of a head. Pure maths. */
type V = [number, number, number];
const len = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const ell = (x: number, y: number, z: number, c: V, r: V) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = len(a, b, d), k1 = len(a / r[0], b / r[1], d / r[2]); return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1; };
const cap = (x: number, y: number, z: number, a: V, b: V, r0: number, r1: number) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))); return len(px - bx * h, py - by * h, pz - bz * h) - (r0 + (r1 - r0) * h); };

const CURLS: { c: V; r: number }[] = [];
for (let row = 0; row < 4; row++) { const n = 15 - row; for (let i = 0; i < n; i++) { const t = (i + (row % 2 ? 0.5 : 0)) / (n - (row % 2 ? 0 : 1)), a = Math.PI * (1.06 - t * 1.12), x = Math.cos(a) * (0.365 - row * 0.012), y = 0.13 + Math.sin(a) * (0.335 + row * 0.052), z = -0.12 + 0.36 * Math.sqrt(Math.max(0, 1 - (x / 0.5) ** 2)) * (1 - row * 0.12) - Math.max(0, 0.12 - Math.sin(a)) * 0.35; CURLS.push({ c: [x, y, z], r: 0.05 }); } }

/** Distance to the face; x to the side, y up, z towards the viewer. Symmetric in x. */
export function face(X: number, y: number, z: number): number {
  const x = Math.abs(X);
  let d = ell(x, y, z, [0, 0.16, -0.16], [0.39, 0.47, 0.46]);
  d = smin(d, ell(x, y, z, [0, -0.17, -0.07], [0.288, 0.4, 0.36]), 0.12);
  d = smin(d, ell(x, y, z, [0.19, -0.045, 0.12], [0.115, 0.1, 0.12]), 0.13); // cheekbone
  d = smin(d, ell(x, y, z, [0, -0.475, 0.16], [0.085, 0.07, 0.088]), 0.15); // chin
  d = smin(d, ell(x, y, z, [0.165, -0.33, -0.02], [0.08, 0.13, 0.15]), 0.17); // jaw corner
  d = smin(d, ell(x, y, z, [0, -0.29, 0.2], [0.15, 0.105, 0.115]), 0.1); // muzzle
  d = smin(d, cap(x, y, z, [0.035, 0.145, 0.285], [0.235, 0.15, 0.17], 0.034, 0.03), 0.075); // brow
  d = smax(d, -ell(x, y, z, [0.142, 0.062, 0.355], [0.088, 0.05, 0.105]), 0.085); // socket
  // eye: ball and two lids
  const ex = 0.14, ey = 0.058, ez = 0.185, ball = len(x - ex, (y - ey) * 1.04, z - ez) - 0.0765; d = smin(d, ball, 0.016);
  const u = (x - ex) / 0.083, up = ey + 0.026 - 0.026 * u * u - 0.004 * u, lo = ey - 0.02 + 0.018 * u * u + 0.002 * u, lid = len(x - ex, y - ey, z - ez) - 0.0865;
  d = smin(d, Math.max(lid, up - y, y - ey - 0.062), 0.02); d = smin(d, Math.max(lid + 0.0015, y - lo, ey - 0.06 - y), 0.022);
  // nose
  d = smin(d, cap(x, y, z, [0, 0.15, 0.272], [0, -0.095, 0.378], 0.03, 0.036), 0.065);
  d = smin(d, ell(x, y, z, [0, -0.104, 0.38], [0.043, 0.036, 0.045]), 0.035); d = smin(d, ell(x, y, z, [0.045, -0.114, 0.342], [0.029, 0.029, 0.042]), 0.03); d = smax(d, -ell(x, y, z, [0.023, -0.145, 0.358], [0.012, 0.012, 0.024]), 0.016);
  // philtrum, lips
  d = smax(d, -cap(x, y, z, [0, -0.175, 0.348], [0, -0.222, 0.35], 0.011, 0.013), 0.03);
  const my = -0.262 + 0.95 * x * x + 0.004 * Math.cos(x * 40);
  d = smin(d, cap(x, y, z, [0.018, -0.242, 0.315], [0.1, -0.2515, 0.26], 0.025, 0.009), 0.026); d = smin(d, cap(x, y, z, [0.0, -0.292, 0.311], [0.08, -0.271, 0.27], 0.031, 0.012), 0.028);
  d = smax(d, -(len(0, (y - my) * 1.2, Math.max(0, 0.26 - z)) - 0.001 + Math.max(0, x - 0.085) * 0.3), 0.02);
  d = smax(d, -ell(x, y, z, [0, -0.365, 0.33], [0.075, 0.02, 0.06]), 0.06); // below the lip
  // hair: rows of archaic curls on a cap, held by a band
  let hair = 9; if (y > -0.12) for (const { c, r } of CURLS) { const dx = X - c[0], dy = y - c[1], dz = z - c[2], q = len(dx, dy, dz); if (q < 0.12) { const a = Math.atan2(dy, dx), spiral = 0.006 * Math.sin(a * 1 + Math.hypot(dx, dy) * 190); hair = smin(hair, q - r + spiral, 0.012); } else hair = Math.min(hair, q - r); }
  d = smin(d, hair, 0.018);
  // ears' place is taken by side locks
  d = smin(d, cap(x, y, z, [0.375, 0.1, -0.03], [0.33, -0.22, -0.09], 0.06, 0.04) + 0.007 * Math.sin(y * 70 + x * 20), 0.03);
  return d;
}

/** Depth at which the mask is cut off. */
export const RIM = -0.07;
/** Polar relief of the face down to the rim: positions, outward normals, an occlusion estimate and the rim itself. First ring in the centre. */
export function facePatch(rings: number, segs: number): { pos: Float32Array; nor: Float32Array; ao: Float32Array; idx: Uint32Array; rim: Float32Array } {
  const n = (rings + 1) * (segs + 1), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), ao = new Float32Array(n), idx = new Uint32Array(rings * segs * 6), rim = new Float32Array(segs * 2), e = 0.0015, cy = 0.03;
  for (let i = 0; i < segs; i++) { const t = (i / segs) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t); let a = 0.2, b = 0.75; for (let s = 0; s < 22; s++) { const m = (a + b) / 2; if (face(c * m, cy + q * m, RIM) < 0) a = m; else b = m; } rim.set([c * a, cy + q * a], i * 2); }
  const last = new Float32Array(segs + 1).fill(0.5);
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= segs; i++) {
    const r = Math.max(1e-3, 1 - Math.pow(1 - j / rings, 1.45)), q = (i % segs) * 2, x = rim[q] * r, y = cy + (rim[q + 1] - cy) * r; let z = last[i] + 0.1; if (j === rings) z = RIM; else for (let s = 0; s < 120; s++) { const d = face(x, y, z); if (d < 0.0002) break; z -= d * 0.75; if (z < RIM) { z = RIM; break; } } last[i] = z;
    const k = (j * (segs + 1) + i) * 3; pos.set([x, y, z], k); let nx = face(x + e, y, z) - face(x - e, y, z), ny = face(x, y + e, z) - face(x, y - e, z), nz = face(x, y, z + e) - face(x, y, z - e); const l = len(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; nor.set([nx, ny, nz], k);
    let o = 0; for (const h of [0.015, 0.04, 0.08]) o += Math.max(0, h - face(x + nx * h, y + ny * h, z + nz * h)) / h; ao[k / 3] = Math.max(0, 1 - o * 0.42);
  }
  let q = 0; for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) { const p = j * (segs + 1) + i, c = p + segs + 1; idx.set([p, c, c + 1, p, c + 1, p + 1], q); q += 6; }
  return { pos, nor, ao, idx, rim };
}
