/** Everything outside the windows: sky, sun, stars, mountains, lake and forest. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';
import type { DayState } from './daylight';

const { Fn, vec2, vec3, vec4, float, uniform, normalize, dot, mix, smoothstep, pow, max, min, abs, floor, fract, sin, exp, positionWorld, cameraPosition, normalWorld, If, time, hash, mx_noise_float, positionLocal, attribute, uv, length } = TSL;

const fbm = (p: N, o = 5): N => { let s: N = float(0), a = 0.5, q = p; for (let i = 0; i < o; i++) { s = s.add(mx_noise_float(q).mul(a)); q = q.mul(2.03).add(7.1); a *= 0.5; } return s; };

export class Landscape {
  readonly group = new THREE.Group();
  readonly u = { sunDir: uniform(new THREE.Vector3(0, 1, 0)), zenith: uniform(new THREE.Color()), horizon: uniform(new THREE.Color()), sunColor: uniform(new THREE.Color()), sunI: uniform(1), skyI: uniform(1), night: uniform(0) };
  /** In GI bakes the sky is replaced by a neutral dome of unit brightness. */
  readonly neutral = uniform(0);
  readonly direct = uniform(1);

  constructor() {
    this.group.name = 'landscape';
    this.sky(); this.terrain(); this.water(); this.forest();
  }

  /** Sky radiance in a direction, without the sun disc. */
  skyBase = (d: N): N => {
    const { zenith, horizon, sunDir, sunColor, skyI, night, sunI } = this.u;
    const h = max(d.y, 0);
    const base = mix(horizon, zenith, pow(h, 0.42).clamp(0, 1));
    const mu = max(dot(d, sunDir), 0);
    const glow = sunColor.mul(pow(mu, 6).mul(0.18).add(pow(mu, 60).mul(0.5))).mul(sunI.mul(0.2));
    return base.mul(skyI).add(glow).mul(mix(1, 0.8, night));
  };

  private sky(): void {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const { sunDir, sunColor, sunI, night, horizon, skyI } = this.u;
    m.colorNode = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toVar();
      const col = this.skyBase(d).toVar();
      const mu = dot(d, sunDir);
      // clouds on a plane 1 unit up
      const up = d.y.max(0.02);
      const cp = d.xz.div(up.add(0.08)).mul(0.9);
      const drift = vec3(cp.x.add(time.mul(0.004)), cp.y, time.mul(0.006));
      const dens = smoothstep(0.02, 0.5, fbm(drift.mul(1.3), 5)).mul(smoothstep(0.02, 0.22, d.y));
      const lit = fbm(drift.mul(1.3).add(vec3(sunDir.x, sunDir.z, 0).mul(0.12)), 3);
      const cloudCol = mix(horizon.mul(0.85), vec3(1).mul(0.55).add(sunColor.mul(0.6)), smoothstep(0.5, -0.3, lit)).mul(skyI.mul(1.05)).add(sunColor.mul(pow(max(mu, 0), 12)).mul(sunI).mul(0.12));
      col.assign(mix(col, cloudCol, dens.mul(0.72)));
      // stars and the galaxy band
      If(night.greaterThan(0.02).and(d.y.greaterThan(0)), () => {
        const sp = d.mul(190).toVar(), cell = floor(sp), r = hash(dot(cell, vec3(1, 57, 113)).add(4096));
        const star = smoothstep(0.42, 0.0, length(fract(sp).sub(0.5))).mul(smoothstep(0.987, 1, r)).mul(r.mul(91.3).fract().mul(2).add(0.5));
        const band = exp(abs(dot(d, normalize(vec3(0.5, 0.35, -0.62)))).mul(-5));
        const milky = fbm(d.mul(5), 4).add(0.45).max(0).mul(band);
        col.addAssign(vec3(0.9, 0.95, 1.1).mul(star).mul(night).mul(dens.oneMinus()).mul(1.6));
        col.addAssign(mix(vec3(0.10, 0.12, 0.22), vec3(0.28, 0.2, 0.2), milky).mul(milky).mul(night).mul(0.5).mul(dens.oneMinus()));
      });
      // moon
      const moonDir = normalize(vec3(-0.35, 0.42, 0.75)), mm = dot(d, moonDir);
      const disc = smoothstep(0.99985, 0.9999, mm);
      const crater = fbm(d.mul(160), 3).mul(0.4).add(0.8);
      col.addAssign(vec3(1, 0.97, 0.9).mul(disc.mul(crater).mul(1.6).add(pow(max(mm, 0), 900).mul(0.12))).mul(night).mul(dens.mul(0.8).oneMinus()));
      // sun disc
      col.addAssign(sunColor.mul(smoothstep(0.99990, 0.99996, mu)).mul(sunI).mul(30).mul(dens.mul(0.9).oneMinus()).mul(this.direct));
      const flat = mix(1.25, 0.8, pow(max(d.y, 0), 0.4));
      return mix(col, vec3(flat), this.neutral);
    })();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(3500, 48, 32), m);
    mesh.frustumCulled = false; mesh.renderOrder = -10; mesh.name = 'sky';
    this.group.add(mesh);
  }

  /** Aerial perspective shared by all outdoor surfaces. */
  private haze = (col: N): N => {
    const v = positionWorld.sub(cameraPosition), dist = length(v), d = v.div(dist.max(0.001));
    const f = exp(dist.mul(-1 / 1500)).oneMinus().mul(exp(positionWorld.y.max(-30).add(30).mul(-1 / 420))).clamp(0, 1);
    const day = mix(col, this.skyBase(normalize(vec3(d.x, 0.03, d.z))), f);
    return mix(day, vec3(0.42), this.neutral);
  };
  private lambert = (albedo: N, n: N): N => {
    const { sunDir, sunColor, sunI, zenith, skyI, night } = this.u;
    const amb = zenith.mul(0.55).add(this.u.horizon.mul(0.35)).mul(skyI).mul(n.y.mul(0.5).add(0.5));
    const moon = vec3(0.12, 0.15, 0.22).mul(night).mul(max(dot(n, normalize(vec3(-0.35, 0.42, 0.75))), 0)).mul(0.35);
    return albedo.mul(amb.add(sunColor.mul(sunI).mul(max(dot(n, sunDir), 0)).mul(0.36).mul(this.direct)).add(moon));
  };

  private static noise(x: number, z: number): number {
    const h = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
    const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  }
  static height(x: number, z: number): number {
    const r = Math.hypot(x, z), N = Landscape.noise;
    let ridge = 0, a = 1, f = 1 / 620, s = 0;
    for (let o = 0; o < 6; o++) { const n = 1 - Math.abs(2 * N(x * f + o * 13.7 + 50, z * f + 80) - 1); ridge += n * n * a; s += a; a *= 0.5; f *= 2.07; }
    ridge /= s;
    const south = Math.max(0, z / (r + 1)); // the valley with the lake opens to the south
    const rise = Math.min(1, Math.max(0, (r - 260) / 1300)), lake = Math.exp(-(((x - 60) / 520) ** 2) - (((z - 620) / 420) ** 2));
    const plateau = 1 - Math.min(1, Math.max(0, (Math.max(Math.abs(x) - 44, Math.abs(z) - 36)) / 60));
    const hills = -14 + 22 * N(x / 90, z / 90) + 8 * N(x / 31, z / 31) - 26 * south * Math.min(1, r / 200);
    const h = hills + ridge * ridge * 620 * rise * (1 - 0.55 * south * Math.exp(-(((r - 600) / 700) ** 2))) - lake * 90;
    return h * (1 - plateau) - 0.4 * plateau;
  }

  private terrain(): void {
    const rings = 130, seg = 220, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= rings; i++) {
      const r = 30 * Math.pow(3000 / 30, i / rings);
      for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, Landscape.height(x, z), z); }
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshBasicNodeMaterial();
    m.colorNode = Fn(() => {
      const p = positionWorld, n = normalWorld.toVar();
      const nz = fbm(p.mul(0.02), 4).toVar(), fine = fbm(p.mul(0.21), 3);
      n.assign(normalize(n.add(vec3(fine, 0, nz).mul(0.35))));
      const grass = mix(vec3(0.055, 0.085, 0.035), vec3(0.12, 0.12, 0.05), smoothstep(-0.3, 0.4, nz));
      const forest = mix(vec3(0.014, 0.032, 0.02), vec3(0.03, 0.055, 0.028), fine.add(0.5));
      const rock = mix(vec3(0.12, 0.115, 0.11), vec3(0.22, 0.21, 0.2), fine.add(0.5));
      const snow = vec3(0.75, 0.79, 0.86);
      const slope = n.y;
      const c = mix(grass, forest, smoothstep(-0.12, 0.1, nz.add(p.y.mul(0.002)))).toVar();
      c.assign(mix(c, rock, smoothstep(0.78, 0.6, slope).max(smoothstep(150, 260, p.y.add(nz.mul(90))))));
      c.assign(mix(c, snow, smoothstep(210, 320, p.y.add(nz.mul(120))).mul(smoothstep(0.45, 0.7, slope))));
      return this.haze(this.lambert(c, n));
    })();
    const mesh = new THREE.Mesh(g, m); mesh.name = 'terrain'; mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  private water(): void {
    const m = new THREE.MeshBasicNodeMaterial();
    const { sunDir, sunColor, sunI, night } = this.u;
    m.colorNode = Fn(() => {
      const p = positionWorld, v = normalize(p.sub(cameraPosition));
      const w = vec3(p.x.mul(0.05), p.z.mul(0.09), time.mul(0.35));
      const n = normalize(vec3(mx_noise_float(w).mul(0.06).add(mx_noise_float(w.mul(4.1)).mul(0.04)), 1, mx_noise_float(w.add(31)).mul(0.06).add(mx_noise_float(w.mul(4.1).add(17)).mul(0.04))));
      const r = v.reflect(n).toVar(); r.y.assign(abs(r.y));
      const fres = pow(float(1).sub(max(dot(v.negate(), n), 0)), 5).mul(0.95).add(0.04);
      const refl = this.skyBase(normalize(r)).toVar();
      refl.addAssign(sunColor.mul(sunI).mul(pow(max(dot(r, sunDir), 0), 350)).mul(6).mul(this.direct));
      refl.addAssign(vec3(1, 0.96, 0.88).mul(pow(max(dot(r, normalize(vec3(-0.35, 0.42, 0.75))), 0), 500)).mul(night).mul(1.2));
      return this.haze(mix(this.u.zenith.mul(this.u.skyI).mul(vec3(0.05, 0.11, 0.12)), refl, fres));
    })();
    const g = new THREE.CircleGeometry(2400, 64); g.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, m); mesh.position.y = -34; mesh.name = 'lake'; mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  private forest(): void {
    const n = 2600, g = new THREE.BufferGeometry();
    // three stacked cones
    const parts = [[0, 1.7, 3.4], [1.5, 1.35, 2.9], [2.9, 0.95, 2.6]].map(([y, r, h]) => { const c = new THREE.ConeGeometry(r, h, 7, 1, true); c.translate(0, y + h / 2 + 0.6, 0); return c.toNonIndexed(); });
    const pos: number[] = [], nor: number[] = [];
    for (const p of parts) { pos.push(...(p.attributes.position.array as any)); nor.push(...(p.attributes.normal.array as any)); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.MeshBasicNodeMaterial();
    m.colorNode = Fn(() => {
      const c = mix(vec3(0.012, 0.03, 0.018), vec3(0.04, 0.07, 0.03), positionLocal.y.div(6).clamp(0, 1));
      return this.haze(this.lambert(c, normalize(normalWorld.add(vec3(0, 0.4, 0)))));
    })();
    const mesh = new THREE.InstancedMesh(g, m, n), mat = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let i = 0, guard = 0;
    while (i < n && guard++ < 60000) {
      const a = rnd() * Math.PI * 2, r = 52 + Math.pow(rnd(), 1.6) * 520, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = Landscape.height(x, z);
      if (y < -32 || y > 190 || (Math.abs(x) < 50 && z > 0 && z < 75) || Landscape.noise(x / 60 + 9, z / 60) < 0.42) continue;
      const s = 1.1 + rnd() * 1.5;
      mesh.setMatrixAt(i++, mat.compose(new THREE.Vector3(x, y - 0.4, z), q.setFromEuler(e.set((rnd() - 0.5) * 0.1, rnd() * 6, (rnd() - 0.5) * 0.1)), new THREE.Vector3(s, s * (1 + rnd() * 0.6), s)));
    }
    mesh.count = i; mesh.frustumCulled = false; mesh.name = 'forest';
    this.group.add(mesh);
  }

  apply(d: DayState): void {
    const u = this.u;
    u.sunDir.value.copy(d.sunDir); u.zenith.value.copy(d.zenith); u.horizon.value.copy(d.horizon); u.sunColor.value.copy(d.sunColor);
    u.sunI.value = d.sunI; u.skyI.value = d.skyI; u.night.value = d.night;
  }
}
