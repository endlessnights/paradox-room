/** A small wooden gentleman in a coat and hat, used where a figure of constant real size is needed. 1 unit tall, standing on y = 0, facing +z. */
import * as THREE from 'three/webgpu';
import type { ModelKit, Mat } from '../../geometry/kit';

export interface Doll { group: THREE.Group; /** Swing of arms and legs, phase in radians, amplitude 0..1. */ stride(phase: number, amp: number): void }
export function doll(kit: () => ModelKit, coat: Mat, trim: Mat, skin: Mat, dark: Mat): Doll {
  const group = new THREE.Group(), limb = (x: number, y: number, f: (k: ModelKit) => void) => { const k = kit(), g = new THREE.Group(); f(k); g.add(k.build('limb')); g.position.set(x, y, 0); group.add(g); return g; };
  const k = kit(), S = { seg: 28, crease: 60 };
  k.lathe(coat, [[0.118, 0.27], [0.124, 0.275], [0.112, 0.36], [0.088, 0.5], [0.084, 0.56], [0.1, 0.66], [0.096, 0.715], [0.06, 0.752], [0.036, 0.765]], [0, 0, 0], S);
  k.lathe(trim, [[0.1255, 0.272], [0.1275, 0.28], [0.1235, 0.29]], [0, 0, 0], S); k.lathe(trim, [[0.088, 0.515], [0.0925, 0.52], [0.0925, 0.54], [0.0875, 0.545]], [0, 0, 0], S); k.lathe(trim, [[0.042, 0.752], [0.05, 0.765], [0.046, 0.785], [0.034, 0.788]], [0, 0, 0], S);
  for (const y of [0.59, 0.635, 0.68]) k.sphere(trim, 0.0085, [0, y, 0.0885 + (y - 0.59) * 0.09], 10);
  k.sphere(skin, 0.0665, [0, 0.846, 0], 28); k.sphere(skin, 0.0125, [0, 0.841, 0.067], 12); for (const s of [-1, 1]) { k.sphere(dark, 0.0072, [s * 0.024, 0.858, 0.0612], 10); k.sphere(skin, 0.013, [s * 0.066, 0.845, 0], 10); }
  k.box(dark, 0.034, 0.0075, 0.012, [0, 0.8235, 0.0625], { bevel: 0.003 });
  k.lathe(dark, [[0.062, 0.888], [0.112, 0.882], [0.115, 0.887], [0.112, 0.892], [0.069, 0.9], [0.064, 0.95], [0.069, 0.994], [0.066, 1.0], [0, 1.0]], [0, 0, 0], S); k.lathe(trim, [[0.0695, 0.899], [0.0705, 0.9], [0.0685, 0.917], [0.066, 0.918]], [0, 0, 0], S);
  group.add(k.build('doll'));
  const arms = [-1, 1].map((s) => limb(s * 0.1, 0.695, (q) => { q.tube(coat, [[0, 0, 0], [s * 0.034, -0.09, 0.004], [s * 0.036, -0.19, 0.022]], 0.0285, { smooth: 12, sides: 14 }); q.sphere(coat, 0.033, [0, 0, 0], 16); q.lathe(trim, [[0.03, -0.012], [0.0325, 0], [0.03, 0.012]], [s * 0.036, -0.188, 0.021], { seg: 18 }); q.sphere(skin, 0.0235, [s * 0.036, -0.215, 0.027], 14); }));
  const legs = [-1, 1].map((s) => limb(s * 0.046, 0.3, (q) => { q.cyl(dark, 0.031, 0.25, [0, -0.125, 0], { seg: 16, top: 0.036 }); q.box(dark, 0.058, 0.044, 0.112, [0, -0.277, 0.018], { bevel: 0.014 }); }));
  return { group, stride: (p, a) => { arms.forEach((g, i) => { g.rotation.x = Math.sin(p) * (i ? 0.75 : -0.75) * a; }); legs.forEach((g, i) => { g.rotation.x = Math.sin(p) * (i ? -0.6 : 0.6) * a; }); } };
}

/** Smooth tapering limb through points [x, y, z, radius]. With `wide` the section is flattened to `flat` across that direction, as a feather is. */
export function limb(k: ModelKit, mat: Mat, pts: [number, number, number, number][], o: { seg?: number; sides?: number; wide?: [number, number, number]; flat?: number } = {}): void {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal'), n = o.seg ?? 40, f = curve.computeFrenetFrames(n, false), lens = curve.getLengths(200), total = lens[200], at: number[] = [];
  for (let i = 0; i < pts.length; i++) at.push(lens[Math.round((i / (pts.length - 1)) * 200)] / total);
  const radius = (s: number) => { let i = 0; while (i < at.length - 2 && s > at[i + 1]) i++; const t = Math.min(1, Math.max(0, (s - at[i]) / (at[i + 1] - at[i] || 1))), q = t * t * (3 - 2 * t); return pts[i][3] * (1 - q) + pts[i + 1][3] * q; };
  const P = Array.from({ length: n + 1 }, (_, i) => curve.getPointAt(i / n)), N: THREE.Vector3[] = [], B: THREE.Vector3[] = []; for (let i = 0; i <= n; i++) { if (o.wide) { const w = new THREE.Vector3(...o.wide), t = f.tangents[i]; w.addScaledVector(t, -w.dot(t)).normalize(); N.push(w); B.push(new THREE.Vector3().crossVectors(t, w)); } else { N.push(f.normals[i]); B.push(f.binormals[i]); } }
  const p = new THREE.Vector3(), w = new THREE.Vector3(), h = new THREE.Vector3();
  k.surface(mat, (u, v) => {
    const x = v * n, i = Math.min(n - 1, Math.max(0, Math.floor(x))), t = x - i, r = Math.max(1e-4, radius(x / n)), a = u * Math.PI * 2; p.lerpVectors(P[i], P[i + 1], t); w.lerpVectors(N[i], N[i + 1], t); h.lerpVectors(B[i], B[i + 1], t);
    p.addScaledVector(w, Math.cos(a) * r).addScaledVector(h, Math.sin(a) * r * (o.flat ?? 1)); return [p.x, p.y, p.z];
  }, o.sides ?? 16, n);
}

/** A dancing crane on one leg, 1 unit tall, looking along +x. */
export function crane(k: ModelKit, body: Mat, dark: Mat): void {
  const L2 = (m: Mat, p: [number, number, number, number][], o = {}) => limb(k, m, p, o);
  L2(body, [[-0.27, 0.49, 0, 0.004], [-0.17, 0.525, 0, 0.05], [-0.05, 0.555, 0, 0.088], [0.07, 0.6, 0, 0.09], [0.16, 0.665, 0, 0.055], [0.21, 0.735, 0, 0.031], [0.205, 0.81, 0, 0.0235], [0.175, 0.875, 0, 0.021], [0.195, 0.94, 0, 0.022], [0.245, 0.965, 0, 0.03], [0.29, 0.958, 0, 0.019]], { seg: 90, sides: 28 });
  L2(dark, [[0.28, 0.96, 0, 0.0165], [0.36, 0.948, 0, 0.0095], [0.47, 0.925, 0, 0.0015]], { sides: 14 }); for (const s of [-1, 1]) k.sphere(dark, 0.0055, [0.262, 0.972, s * 0.0255], 10);
  for (let i = 0; i < 3; i++) L2(dark, [[0.225, 0.985, 0, 0.006], [0.15 - i * 0.012, 1.0 - i * 0.012, (i - 1) * 0.02, 0.004], [0.08, 0.985 - i * 0.028, (i - 1) * 0.04, 0.0008]], { sides: 8, seg: 18 });
  L2(body, [[-0.01, 0.5, 0.03, 0.045], [-0.02, 0.42, 0.028, 0.027], [-0.035, 0.36, 0.022, 0.0125]]); L2(dark, [[-0.035, 0.37, 0.022, 0.0115], [-0.045, 0.27, 0.016, 0.0125], [-0.02, 0.14, 0.006, 0.0085], [0, 0.012, 0, 0.0095]]);
  const toes = (x: number, y: number, z: number, d: number) => { for (const a of [-0.5, 0, 0.5, Math.PI]) { const l = a > 3 ? 0.035 : 0.085; L2(dark, [[x, y, z, 0.0085], [x + Math.cos(a) * l * 0.5, y + 0.004 - d * l * 0.45, z + Math.sin(a) * l * 0.5, 0.0065], [x + Math.cos(a) * l * (1 - d * 0.45), y - 0.006 - d * l * 0.9, z + Math.sin(a) * l, 0.002]], { sides: 8, seg: 12 }); } };
  toes(0, 0.012, 0, 0); L2(body, [[0.03, 0.52, -0.035, 0.045], [0.09, 0.455, -0.042, 0.028], [0.15, 0.405, -0.045, 0.0125]]); L2(dark, [[0.145, 0.41, -0.045, 0.0115], [0.185, 0.375, -0.045, 0.0125], [0.15, 0.29, -0.042, 0.0085], [0.115, 0.2, -0.04, 0.0085]]); toes(0.115, 0.2, -0.04, 1);
  for (let i = 0; i < 7; i++) { const z = (i - 3) * 0.02; L2(dark, [[-0.16, 0.53, z * 0.8, 0.012], [-0.28, 0.5 - Math.abs(z), z * 1.5, 0.02], [-0.37 + Math.abs(z), 0.4, z * 1.9, 0.016], [-0.39 + Math.abs(z) * 1.5, 0.31 + Math.abs(z), z * 2.1, 0.001]], { wide: [0, 0, 1], flat: 0.22, sides: 10, seg: 22 }); }
  for (const s of [-1, 1]) {
    const up = s > 0 ? 1 : 0.62, arm: [number, number, number, number][] = [[0.09, 0.645, s * 0.05, 0.034], [0.06, 0.645 + 0.11 * up, s * 0.15, 0.026], [0.09, 0.645 + 0.2 * up, s * 0.27, 0.019], [0.05, 0.645 + 0.3 * up, s * 0.39, 0.009]]; L2(body, arm, { sides: 14 }); const c = new THREE.CatmullRomCurve3(arm.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    for (let i = 0; i < 15; i++) { const t = (i + 0.4) / 15, p = c.getPoint(t), tip = Math.max(0, t - 0.45) / 0.55, len = 0.2 + 0.13 * Math.sin(t * 2.2), dx = -0.82 + tip * 0.5, dy = -0.42 + tip * (0.55 + 0.6 * up), dz = s * (0.12 + tip * 0.85), l = Math.hypot(dx, dy, dz), v = (q: number, r: number): [number, number, number, number] => [p.x + (dx / l) * len * q, p.y + (dy / l) * len * q - q * q * 0.035 * (1 - tip), p.z + (dz / l) * len * q, r]; L2(i > 8 ? dark : body, [v(0, 0.008), v(0.35, 0.0185), v(0.8, 0.0165), v(1, 0.001)], { wide: [0.25 * tip, 0.3 + tip * 0.2, s * (1 - tip * 0.7)], flat: 0.2, sides: 10, seg: 16 }); }
  }
}
