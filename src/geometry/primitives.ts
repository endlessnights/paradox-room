/** Raw indexed geometry builders. UVs are in metres so materials tile at real scale. */
import * as THREE from 'three/webgpu';

export interface RawGeo { pos: number[]; nor: number[]; uv: number[]; idx: number[] }
export const raw = (): RawGeo => ({ pos: [], nor: [], uv: [], idx: [] });
export type V3 = [number, number, number];

export function toGeometry(g: RawGeo): THREE.BufferGeometry {
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
  b.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
  b.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
  b.setIndex(g.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(g.idx, 1) : new THREE.Uint16BufferAttribute(g.idx, 1));
  return b;
}

/** Box with smooth chamfered edges (or a plain box when bevel = 0). `grain` picks which axis maps to V. */
export function boxGeo(w: number, h: number, d: number, bevel = 0, grain: 'x' | 'y' | 'z' | 'auto' = 'auto'): RawGeo {
  const g = raw();
  const half = [w / 2, h / 2, d / 2];
  const r = Math.min(bevel, w / 2.01, h / 2.01, d / 2.01);
  const longest = half.indexOf(Math.max(...half));
  const gAxis = grain === 'auto' ? longest : grain === 'x' ? 0 : grain === 'y' ? 1 : 2;
  // [normal axis, u axis, v axis, sign], wound counter-clockwise seen from outside
  const faces: [number, number, number, number][] = [[0, 1, 2, 1], [0, 2, 1, -1], [1, 2, 0, 1], [1, 0, 2, -1], [2, 0, 1, 1], [2, 1, 0, -1]];
  for (const [ax, u, v, sign] of faces) {
    const us = r > 0 ? [-half[u], -(half[u] - r), half[u] - r, half[u]] : [-half[u], half[u]];
    const vs = r > 0 ? [-half[v], -(half[v] - r), half[v] - r, half[v]] : [-half[v], half[v]];
    const base = g.pos.length / 3;
    for (const b of vs) for (const a of us) {
      const p = [0, 0, 0]; p[ax] = half[ax] * sign; p[u] = a; p[v] = b;
      const n = [0, 0, 0]; n[ax] = sign;
      if (r > 0) {
        const inner = p.map((c, i) => Math.max(-(half[i] - r), Math.min(half[i] - r, c)));
        const dv = p.map((c, i) => c - inner[i]);
        const l = Math.hypot(dv[0], dv[1], dv[2]);
        for (let i = 0; i < 3; i++) { n[i] = dv[i] / l; p[i] = inner[i] + n[i] * r; }
      }
      g.pos.push(p[0], p[1], p[2]); g.nor.push(n[0], n[1], n[2]);
      if (v === gAxis || (u !== gAxis && v === 1)) g.uv.push(p[u], p[v]); else g.uv.push(p[v], p[u]);
    }
    const nu = us.length, nv = vs.length;
    for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
      const a = base + j * nu + i, b = a + 1, c = a + nu, dd = c + 1;
      g.idx.push(a, b, dd, a, dd, c);
    }
  }
  return g;
}

/** Surface of revolution around Y. Profile points are [radius, y], bottom to top, outside on the right. */
export function latheGeo(profile: [number, number][], seg = 32, crease = 35, arc = Math.PI * 2): RawGeo {
  const g = raw();
  const cos = Math.cos((crease * Math.PI) / 180);
  const n = profile.length;
  const segN: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const dr = profile[i + 1][0] - profile[i][0], dy = profile[i + 1][1] - profile[i][1], l = Math.hypot(dr, dy) || 1;
    segN.push([dy / l, -dr / l]);
  }
  // Vertices are duplicated where the profile has a sharp corner.
  const rows: { r: number; y: number; nr: number; ny: number; v: number }[] = [];
  const pairs: [number, number][] = [];
  let len = 0;
  const join = (i: number, j: number): [number, number] => {
    const a = segN[i], b = segN[j];
    if (!b || a[0] * b[0] + a[1] * b[1] < cos) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  const maxR = Math.max(...profile.map((p) => p[0]));
  for (let i = 0; i < n - 1; i++) {
    const l = Math.hypot(profile[i + 1][0] - profile[i][0], profile[i + 1][1] - profile[i][1]);
    if (l < 1e-7) continue;
    const n0 = join(i, i - 1), n1 = join(i, i + 1);
    rows.push({ r: profile[i][0], y: profile[i][1], nr: n0[0], ny: n0[1], v: len });
    len += l;
    rows.push({ r: profile[i + 1][0], y: profile[i + 1][1], nr: n1[0], ny: n1[1], v: len });
    pairs.push([rows.length - 2, rows.length - 1]);
  }
  for (const row of rows) for (let s = 0; s <= seg; s++) {
    const a = (s / seg) * arc, c = Math.cos(a), si = Math.sin(a);
    g.pos.push(row.r * c, row.y, row.r * si); g.nor.push(row.nr * c, row.ny, row.nr * si); g.uv.push(a * maxR, row.v);
  }
  for (const [p, q] of pairs) for (let s = 0; s < seg; s++) {
    const a = p * (seg + 1) + s, b = a + 1, c = q * (seg + 1) + s, d = c + 1;
    if (rows[p].r > 1e-6) g.idx.push(a, d, b);
    if (rows[q].r > 1e-6) g.idx.push(a, c, d);
  }
  return g;
}

export function cylGeo(rTop: number, rBottom: number, h: number, seg = 24, bevel = 0): RawGeo {
  const y0 = -h / 2, y1 = h / 2;
  if (bevel <= 0) return latheGeo([[0, y0], [rBottom, y0], [rTop, y1], [0, y1]], seg);
  const b = Math.min(bevel, h / 2.2, Math.min(rTop || rBottom, rBottom || rTop) / 1.5), k = b * 0.29;
  return latheGeo([[0, y0], [rBottom - b, y0], [rBottom - k, y0 + k], [rBottom, y0 + b], [rTop, y1 - b], [rTop - k, y1 - k], [rTop - b, y1], [0, y1]], seg, 50);
}

export function sphereGeo(r: number, seg = 24, rings = 16): RawGeo {
  const prof: [number, number][] = [];
  for (let i = 0; i <= rings; i++) { const a = -Math.PI / 2 + (i / rings) * Math.PI; prof.push([Math.max(0, Math.cos(a)) * r, Math.sin(a) * r]); }
  prof[0][0] = 0; prof[rings][0] = 0;
  return latheGeo(prof, seg, 80);
}

/** Round tube through points, with parallel-transported frames. */
export function tubeGeo(points: V3[], radius: number | ((u: number) => number), sides = 10, closed = false, caps = true): RawGeo {
  const g = raw(), n = points.length;
  const P = points.map((p) => new THREE.Vector3(...p));
  const T = P.map((_, i) => {
    const a = closed ? P[(i + n - 1) % n] : P[Math.max(0, i - 1)], b = closed ? P[(i + 1) % n] : P[Math.min(n - 1, i + 1)];
    return new THREE.Vector3().subVectors(b, a).normalize();
  });
  const N0 = Math.abs(T[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const N: THREE.Vector3[] = [N0.clone().addScaledVector(T[0], -N0.dot(T[0])).normalize()];
  const q = new THREE.Quaternion();
  for (let i = 1; i < n; i++) { q.setFromUnitVectors(T[i - 1], T[i]); N.push(N[i - 1].clone().applyQuaternion(q).normalize()); }
  let twist = 0;
  if (closed) {
    q.setFromUnitVectors(T[n - 1], T[0]);
    const end = N[n - 1].clone().applyQuaternion(q), bin = new THREE.Vector3().crossVectors(T[0], N[0]);
    twist = Math.atan2(end.dot(bin), end.dot(N[0]));
  }
  const rings = closed ? n + 1 : n;
  const B = new THREE.Vector3();
  let len = 0;
  for (let i = 0; i < rings; i++) {
    const k = i % n;
    if (i > 0) len += P[k].distanceTo(P[(i - 1) % n]);
    const r = typeof radius === 'number' ? radius : radius(i / (rings - 1));
    const off = closed ? (-twist * i) / n : 0;
    // After a full closed loop the frame comes back rotated by `twist`.
    const nk = i === n && closed ? N[n - 1].clone().applyQuaternion(q) : N[k];
    B.crossVectors(T[k], nk);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2 + off, c = Math.cos(a), si = Math.sin(a);
      const nx = nk.x * c + B.x * si, ny = nk.y * c + B.y * si, nz = nk.z * c + B.z * si;
      g.pos.push(P[k].x + nx * r, P[k].y + ny * r, P[k].z + nz * r); g.nor.push(nx, ny, nz); g.uv.push((s / sides) * Math.PI * 2 * r, len);
    }
  }
  for (let i = 0; i < rings - 1; i++) for (let s = 0; s < sides; s++) {
    const a = i * (sides + 1) + s, b = a + 1, c = a + sides + 1, d = c + 1;
    g.idx.push(a, b, d, a, d, c);
  }
  if (!closed && caps) for (const [k, dir] of [[0, -1], [n - 1, 1]] as const) {
    const base = g.pos.length / 3, t = T[k].clone().multiplyScalar(dir);
    g.pos.push(P[k].x, P[k].y, P[k].z); g.nor.push(t.x, t.y, t.z); g.uv.push(0, 0);
    for (let s = 0; s <= sides; s++) {
      const o = (k * (sides + 1) + s) * 3;
      g.pos.push(g.pos[o], g.pos[o + 1], g.pos[o + 2]); g.nor.push(t.x, t.y, t.z); g.uv.push(0, 0);
    }
    for (let s = 0; s < sides; s++) if (dir < 0) g.idx.push(base, base + 2 + s, base + 1 + s); else g.idx.push(base, base + 1 + s, base + 2 + s);
  }
  return g;
}

/** Any three.js geometry to RawGeo with box-projected metre UVs. */
export function fromThree(src: THREE.BufferGeometry, boxUv = true): RawGeo {
  if (!src.attributes.normal) src.computeVertexNormals();
  const p = src.attributes.position, n = src.attributes.normal, u = src.attributes.uv;
  const g = raw();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    g.pos.push(x, y, z); g.nor.push(nx, ny, nz);
    if (!boxUv && u) g.uv.push(u.getX(i), u.getY(i));
    else {
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      if (ax >= ay && ax >= az) g.uv.push(z, y); else if (ay >= az) g.uv.push(x, z); else g.uv.push(x, y);
    }
  }
  if (src.index) for (let i = 0; i < src.index.count; i++) g.idx.push(src.index.getX(i)); else for (let i = 0; i < p.count; i++) g.idx.push(i);
  return g;
}

/** Parametric surface grid with central-difference normals; fn takes u, v in 0..1. */
export function surfaceGeo(fn: (u: number, v: number) => V3, nu: number, nv: number, uvScale: [number, number] = [1, 1]): RawGeo {
  const g = raw(), e = 1e-4;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, p = fn(u, v);
    const a = fn(u + e, v), b = fn(u - e, v), c = fn(u, v + e), d = fn(u, v - e);
    const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    g.pos.push(p[0], p[1], p[2]); g.nor.push(nx, ny, nz); g.uv.push(u * uvScale[0], v * uvScale[1]);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    g.idx.push(a, b, d, a, d, c);
  }
  return g;
}
