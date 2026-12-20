/** Materials and small mechanical parts shared by the exhibits of the optics laboratory. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { wavelengthColor } from '../../visual/color';
import type { ModelKit } from '../../geometry/kit';
import type { V3 } from '../../geometry/primitives';

const { uv, vec3, float, mix, smoothstep, fract, fwidth, length, color, dot, normalView, positionViewDirection, abs, normalLocal } = TSL;

/** Solid piece of polished glass: clear in the middle, bright at grazing angles. Every exhibit makes its own. */
export function solidGlass(tint = 0xa8d8cf, o: { body?: number; rim?: number; name?: string } = {}): THREE.MeshPhysicalNodeMaterial {
  const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.03, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const f = float(1).sub(abs(dot(normalView, positionViewDirection))).pow(3), wall = float(1).sub(abs(normalLocal.y));
  m.colorNode = color(tint); m.opacityNode = f.mul(o.rim ?? 0.5).add(o.body ?? 0.12).add(wall.mul(0.05)).clamp(0, 1); m.ior = 1.6; m.name = o.name ?? `solid-glass-${tint.toString(16)}`;
  return m;
}
/** Steel optical table with tapped holes every `pitch` metres. UVs are metres. */
export function breadboard(pitch = 0.05): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), q = uv().div(pitch).toVar(), c = fract(q).sub(0.5), d = length(c).mul(pitch).toVar(), w = fwidth(q.x).add(fwidth(q.y)).mul(pitch * 0.5).clamp(0.0004, 0.02);
  const hole = smoothstep(float(0.0042).add(w), float(0.0042).sub(w), d).mul(smoothstep(0.03, 0.012, w)), rim = smoothstep(float(0.0066).add(w), float(0.0062).sub(w), d).sub(hole).max(0);
  m.colorNode = mix(mix(vec3(0.085, 0.09, 0.1), vec3(0.16, 0.17, 0.185), rim), vec3(0.004), hole); m.metalnessNode = float(0.75).mul(hole.oneMinus()); m.roughnessNode = mix(float(0.42), float(0.9), hole); m.name = 'breadboard';
  return m;
}
/** Plane lying on a table top with UVs in metres. */
export function tablePlane(w: number, d: number, m: THREE.Material, y: number): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, d), q = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < q.count; i++) q.setXY(i, q.getX(i) * w, q.getY(i) * d);
  const o = new THREE.Mesh(g, m); o.rotation.x = -Math.PI / 2; o.position.y = y; o.receiveShadow = true; return o;
}
/** Soft cone or cylinder of light in dusty air, brightest along the axis. */
export function beamMaterial(tint: N, power: N | number = 1): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  m.colorNode = tint.mul(abs(dot(normalView, positionViewDirection)).pow(2.2)).mul(power).mul(GLOW); m.name = 'beam'; return m;
}
/** Wavelengths spaced evenly in refraction (1/λ²), denser in the blue, with weights that add up to neutral white. */
export function whiteSet(n: number, from = 405, to = 690): { nm: number; c: THREE.Color }[] {
  const s = new THREE.Color(0, 0, 0), a = 1 / to ** 2, b = 1 / from ** 2, list = Array.from({ length: n }, (_, i) => { const nm = 1 / Math.sqrt(a + ((b - a) * (i + 0.5)) / n), c = wavelengthColor(nm).multiplyScalar(nm ** 3 / 1.5e8); s.add(c); return { nm, c }; });
  for (const l of list) l.c.setRGB(l.c.r / s.r, l.c.g / s.g, l.c.b / s.b, THREE.LinearSRGBColorSpace); return list;
}
/** Magnetic foot with a post; the top of the post is the origin, the table lies `h` below. */
export function foot(k: ModelKit, h: number, r = 0.032): void {
  k.lathe('steelDark', [[r, -h], [r, -h + 0.008], [r * 0.9, -h + 0.011], [0.011, -h + 0.013], [0.009, -h + 0.016]], [0, 0, 0], { seg: 24 }); k.cyl('steel', 0.0065, h - 0.012, [0, -h / 2 + 0.004, 0], { seg: 12 });
  k.knob('brassDark', 0.0055, 0.01, [0.0085, -h + 0.024, 0], [0, 0, -Math.PI / 2]);
}
/** Ring mount around the local x axis; R is the free radius. */
export function ringMount(k: ModelKit, R: number, mat: 'brass' | 'brassDark' | 'enamelBlack' | 'steelDark' = 'enamelBlack', t = 0.016, seg = 40): void {
  k.lathe(mat, [[R, -t / 2], [R * 1.2, -t / 2], [R * 1.25, -t / 4], [R * 1.25, t / 4], [R * 1.2, t / 2], [R, t / 2], [R, -t / 2]], [0, 0, 0], { r: [0, 0, -Math.PI / 2], seg });
}
/** Engraved ticks on a dial facing +Z; `n` ticks over `arc` radians, centred at the top. */
export function dialTicks(k: ModelKit, R: number, n: number, p: V3, o: { arc?: number; len?: number; major?: number; mat?: 'ivory' | 'black' | 'brass'; from?: number } = {}): void {
  const arc = o.arc ?? Math.PI * 2, g = k.at(p[0], p[1], p[2]), m = arc > 6.28 ? n : n - 1;
  for (let i = 0; i < n; i++) { const a = (o.from ?? Math.PI / 2 + arc / 2) - (i / m) * arc, big = i % (o.major ?? 5) === 0, l = (o.len ?? R * 0.08) * (big ? 1.7 : 1); g.box(o.mat ?? 'ivory', l, R * (big ? 0.014 : 0.008), 0.0008, [Math.cos(a) * (R - l / 2), Math.sin(a) * (R - l / 2), 0], { r: [0, 0, a], bevel: 0 }); }
}

/**
 * Merges the solid meshes of many moving parts into one mesh per material. Every part is a bone, so a table full
 * of loose instruments costs a dozen draw calls. Meshes flagged `userData.live` stay as they are.
 */
export function rigParts(parent: THREE.Object3D, bones: THREE.Bone[]): THREE.SkinnedMesh[] {
  interface Bucket { mat: THREE.Material; pos: number[]; nor: number[]; uv: number[]; idx: number[]; si: number[]; sw: number[]; order: number; cast: boolean }
  const by = new Map<THREE.Material, Bucket>(), v = new THREE.Vector3(), m = new THREE.Matrix4(), nm = new THREE.Matrix3();
  parent.updateMatrixWorld(true);
  bones.forEach((bone, b) => {
    const inv = bone.matrixWorld.clone().invert(), list: THREE.Mesh[] = [], walk = (o: THREE.Object3D) => { for (const c of o.children) { if ((c as THREE.Bone).isBone || c.userData.live) continue; if ((c as THREE.Mesh).isMesh) list.push(c as THREE.Mesh); walk(c); } }; walk(bone);
    for (const o of list) {
      const g = o.geometry, mat = o.material as THREE.Material, P = g.attributes.position, N3 = g.attributes.normal, U = g.attributes.uv; let k = by.get(mat); if (!k) by.set(mat, (k = { mat, pos: [], nor: [], uv: [], idx: [], si: [], sw: [], order: o.renderOrder, cast: o.castShadow }));
      m.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(m); const base = k.pos.length / 3;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); k.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(N3, i).applyMatrix3(nm).normalize(); k.nor.push(v.x, v.y, v.z); k.uv.push(U.getX(i), U.getY(i)); k.si.push(b, 0, 0, 0); k.sw.push(1, 0, 0, 0); }
      for (let i = 0; i < g.index!.count; i++) k.idx.push(base + g.index!.getX(i)); g.dispose(); o.removeFromParent();
    }
  });
  const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  return [...by.values()].map((k) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(k.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(k.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(k.uv, 2)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(k.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(k.sw, 4)); g.setIndex(k.idx);
    const s = new THREE.SkinnedMesh(g, k.mat); s.bind(skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = k.cast; s.receiveShadow = !k.mat.transparent; s.renderOrder = k.order; s.name = `rig:${k.mat.name}`; parent.add(s); return s;
  });
}

/**
 * Light arriving from the world direction `d`, taken from the reflection cubes every polished material of the
 * museum uses. For shaders that bend rays themselves. `rough` blurs it, 0 to 1.
 */
export function hallLight(d: N, rough: N | number = 0): N {
  const make = (THREE.MeshStandardNodeMaterial.prototype as any).setupEnvironment, node = make.call({ userData: {} }, null) as { env?: { radiance(d: N, r: N): N } } | null;
  return node?.env ? node.env.radiance(d, typeof rough === 'number' ? float(rough) : rough) : vec3(0.1).mul(GLOW);
}
