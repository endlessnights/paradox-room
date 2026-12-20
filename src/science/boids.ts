/** Flocking after Craig Reynolds (1987): separation, alignment, cohesion, in a vertical cylinder, with a predator and a visitor's finger. */
export interface FlockRules { separation: number; alignment: number; cohesion: number; view: number; speed: number; fear: number; /** >0 attracts, <0 scares. */ finger: number }
export class Flock {
  readonly pos: Float32Array; readonly vel: Float32Array; readonly acc: Float32Array;
  readonly hunter = new Float32Array([0.4, 0, 0, 0.2, 0, 0.1]); hunting = false;
  /** Finger position; `touching` switches it on. */
  readonly finger = new Float32Array(3); touching = false;
  count: number; private head: Int32Array; private next: Int32Array; private nx = 0; private ny = 0; private t = 0;
  constructor(readonly max: number, readonly R: number, readonly H: number, rnd: () => number = Math.random) {
    this.count = max; this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.acc = new Float32Array(max * 3); this.head = new Int32Array(0); this.next = new Int32Array(max); this.scatter(rnd);
  }
  scatter(rnd: () => number = Math.random): void { for (let i = 0; i < this.max; i++) { const a = rnd() * 6.2832, r = this.R * 0.8 * Math.sqrt(rnd()), b = rnd() * 6.2832; this.pos.set([r * Math.cos(a), (rnd() - 0.5) * this.H * 0.8, r * Math.sin(a)], i * 3); this.vel.set([0.25 * Math.cos(b), (rnd() - 0.5) * 0.1, 0.25 * Math.sin(b)], i * 3); } }
  private grid(cell: number): void {
    const { R, H, pos, count } = this; this.nx = Math.max(1, Math.ceil((2 * R) / cell)); this.ny = Math.max(1, Math.ceil(H / cell)); const n = this.nx * this.nx * this.ny; if (this.head.length < n) this.head = new Int32Array(n); this.head.fill(-1);
    for (let i = 0; i < count; i++) { const c = this.cell(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], cell); this.next[i] = this.head[c]; this.head[c] = i; }
  }
  private cx(v: number, half: number, cell: number, n: number): number { const c = Math.floor((v + half) / cell); return c < 0 ? 0 : c >= n ? n - 1 : c; }
  private cell(x: number, y: number, z: number, cell: number): number { return (this.cx(y, this.H / 2, cell, this.ny) * this.nx + this.cx(z, this.R, cell, this.nx)) * this.nx + this.cx(x, this.R, cell, this.nx); }
  /** Number of others within `view` of boid i; for tests and read-outs. Call after `step`. */
  neighbours(i: number, view: number): number { let n = 0; const p = this.pos; for (let j = 0; j < this.count; j++) if (j !== i && (p[j * 3] - p[i * 3]) ** 2 + (p[j * 3 + 1] - p[i * 3 + 1]) ** 2 + (p[j * 3 + 2] - p[i * 3 + 2]) ** 2 < view * view) n++; return n; }
  /** Every individual looks at no more than `LIMIT` neighbours, as real starlings do. */
  static LIMIT = 24;
  step(dt: number, k: FlockRules): void {
    const { pos, vel, acc, count, R, H, hunter: q, finger: f } = this, V = k.view, V2 = V * V, near = V * 0.42, N2 = near * near, vmax = k.speed, vmin = k.speed * 0.45; this.t += dt; this.grid(V); const { nx, ny, head, next } = this;
    for (let i = 0; i < count; i++) {
      const o = i * 3, x = pos[o], y = pos[o + 1], z = pos[o + 2]; let n = 0, mx = 0, my = 0, mz = 0, ax = 0, ay = 0, az = 0, sx = 0, sy = 0, sz = 0;
      const ix = this.cx(x, R, V, nx), iy = this.cx(y, H / 2, V, ny), iz = this.cx(z, R, V, nx);
      scan: for (let b = iy ? iy - 1 : 0; b <= iy + 1 && b < ny; b++) for (let c = iz ? iz - 1 : 0; c <= iz + 1 && c < nx; c++) for (let a = ix ? ix - 1 : 0; a <= ix + 1 && a < nx; a++) for (let j = head[(b * nx + c) * nx + a]; j >= 0; j = next[j]) {
        if (j === i) continue; const u = j * 3, dx = pos[u] - x, dy = pos[u + 1] - y, dz = pos[u + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > V2) continue;
        mx += dx; my += dy; mz += dz; ax += vel[u]; ay += vel[u + 1]; az += vel[u + 2]; if (d2 < N2) { const w = (1 - Math.sqrt(d2) / near) / (Math.sqrt(d2) + 1e-4); sx -= dx * w; sy -= dy * w; sz -= dz * w; } if (++n >= Flock.LIMIT) break scan;
      }
      let fx = 0, fy = 0, fz = 0; if (n) { const c = (k.cohesion * 5) / n, g = (k.alignment * 2.6) / n; fx = mx * c + (ax - n * vel[o]) * g + sx * k.separation * 0.42; fy = my * c + (ay - n * vel[o + 1]) * g + sy * k.separation * 0.42; fz = mz * c + (az - n * vel[o + 2]) * g + sz * k.separation * 0.42; }
      // glass walls, bottom and surface push back softly
      const r = Math.hypot(x, z), wall = R - 0.16; if (r > wall) { const w = ((r - wall) / 0.16) * 3.2 / r; fx -= x * w; fz -= z * w; } const top = H / 2 - 0.16; if (Math.abs(y) > top) fy -= Math.sign(y) * ((Math.abs(y) - top) / 0.16) * 3;
      if (this.hunting) { const dx = x - q[0], dy = y - q[1], dz = z - q[2], d2 = dx * dx + dy * dy + dz * dz, F = 0.5; if (d2 < F * F) { const d = Math.sqrt(d2) + 1e-4, w = (k.fear * 5 * (1 - d / F)) / d; fx += dx * w; fy += dy * w; fz += dz * w; } }
      if (this.touching && k.finger) { const dx = f[0] - x, dy = f[1] - y, dz = f[2] - z, d = Math.hypot(dx, dy, dz) + 1e-4, F = 0.9; if (d < F) { const w = (k.finger * 2.4 * (1 - d / F)) / d; fx += dx * w; fy += dy * w; fz += dz * w; } }
      acc[o] = fx; acc[o + 1] = fy - vel[o + 1] * 0.5; acc[o + 2] = fz;
    }
    for (let i = 0; i < count; i++) {
      const o = i * 3; for (let c = 0; c < 3; c++) vel[o + c] += acc[o + c] * dt; const s = Math.hypot(vel[o], vel[o + 1], vel[o + 2]) || 1e-6, g = s > vmax ? vmax / s : s < vmin ? vmin / s : 1; for (let c = 0; c < 3; c++) { vel[o + c] *= g; pos[o + c] += vel[o + c] * dt; }
      const r = Math.hypot(pos[o], pos[o + 2]); if (r > R) { pos[o] *= R / r; pos[o + 2] *= R / r; } pos[o + 1] = Math.max(-H / 2, Math.min(H / 2, pos[o + 1]));
    }
    if (this.hunting) this.hunt(dt, vmax);
  }
  /** The predator swims at the densest place it can see. */
  private hunt(dt: number, vmax: number): void {
    const q = this.hunter, p = this.pos; let x = 0, y = 0, z = 0, w = 0; for (let i = 0; i < this.count; i += 3) { const dx = p[i * 3] - q[0], dy = p[i * 3 + 1] - q[1], dz = p[i * 3 + 2] - q[2], k = 1 / (0.04 + dx * dx + dy * dy + dz * dz); x += dx * k; y += dy * k; z += dz * k; w += k; }
    const l = Math.hypot(x, y, z) || 1, a = 0.9; void w; q[3] += (x / l) * a * dt; q[4] += (y / l) * a * 0.6 * dt; q[5] += (z / l) * a * dt; const r = Math.hypot(q[0], q[2]), R = this.R - 0.24; if (r > R) { const g = ((r - R) / 0.2) * 4 / r; q[3] -= q[0] * g * dt; q[5] -= q[2] * g * dt; } const H = this.H / 2 - 0.22; if (Math.abs(q[1]) > H) q[4] -= Math.sign(q[1]) * 3 * dt;
    const s = Math.hypot(q[3], q[4], q[5]) || 1, m = Math.min(1, (vmax * 1.12) / s); for (let c = 0; c < 3; c++) { q[3 + c] *= m; q[c] += q[3 + c] * dt; } const r2 = Math.hypot(q[0], q[2]); if (r2 > this.R - 0.1) { const g = (this.R - 0.1) / r2; q[0] *= g; q[2] *= g; } q[1] = Math.max(-this.H / 2 + 0.1, Math.min(this.H / 2 - 0.1, q[1]));
  }
  /** 1 = everybody swims the same way, near 0 = disorder. */
  order(): number { let x = 0, y = 0, z = 0; const v = this.vel, n = this.count; for (let i = 0; i < n; i++) { const o = i * 3, s = Math.hypot(v[o], v[o + 1], v[o + 2]) || 1; x += v[o] / s; y += v[o + 1] / s; z += v[o + 2] / s; } return Math.hypot(x, y, z) / n; }
}
