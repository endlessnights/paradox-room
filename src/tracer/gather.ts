/** Collects the opaque triangles of the museum in world space for the path tracer. */
import * as THREE from 'three/webgpu';
import type { TraceMesh } from '../workers/tracer.worker';

const S = new DataView(new ArrayBuffer(4));
const snorm = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 0xffff;
/** Octahedral unit vector in one word, the counterpart of `oct` in the shader. */
export function packNormal(x: number, y: number, z: number): number {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / l, v = y / l;
  if (z < 0) { const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1); v = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = a; }
  return (snorm(u) | (snorm(v) << 16)) >>> 0;
}
export function unpackNormal(w: number): [number, number, number] {
  S.setUint32(0, w); const v0 = S.getInt16(0) / 32767, u0 = S.getInt16(2) / 32767, z = 1 - Math.abs(u0) - Math.abs(v0), t = Math.max(-z, 0), u = u0 + (u0 >= 0 ? -t : t), v = v0 + (v0 >= 0 ? -t : t), l = Math.hypot(u, v, z);
  return [u / l, v / l, z / l];
}
const half = THREE.DataUtils.toHalfFloat, clampH = (v: number) => Math.max(-60000, Math.min(60000, v));

export interface Gathered { mesh: TraceMesh; materials: THREE.Material[]; count: number; skipped: number }
interface Item { m: THREE.Mesh; mat: THREE.Material; tris: number; copies: number }

/** Things drawn in the vertex shader have no triangles on the CPU: they are seen directly but cast no traced shadow. */
const usable = (m: THREE.Mesh, mat: any): boolean => {
  const g = m.geometry, p: any = g?.attributes?.position;
  return !!p && !mat.positionNode && !mat.vertexNode && !mat.transparent && !(mat.transmission > 0) && mat.visible !== false && !(g as any).isInstancedBufferGeometry && !p.isStorageBufferAttribute && !p.isStorageInstancedBufferAttribute && mat.blending !== THREE.AdditiveBlending && !(m as any).isSkinnedMesh;
};

export async function gather(root: THREE.Object3D, skip: (o: THREE.Object3D) => boolean, eye: THREE.Vector3, limit: number, pause: () => Promise<void>): Promise<Gathered> {
  const items: Item[] = []; let skipped = 0;
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || skip(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material, g = m.geometry;
      if (usable(m, mat)) { const n = g.index ? g.index.count : g.attributes.position.count, r = Math.min(n, g.drawRange.count) / 3, copies = (m as any).isInstancedMesh ? (m as any).count : 1; items.push({ m, mat, tris: Math.floor(r), copies }); } else if (!mat.transparent) skipped++;
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  // If the scene is too big, the farthest pieces go first.
  const c = new THREE.Vector3(), dist = new Map<Item, number>();
  for (const it of items) { if (!it.m.geometry.boundingSphere) it.m.geometry.computeBoundingSphere(); const s = it.m.geometry.boundingSphere!; dist.set(it, it.copies > 1 ? 0 : c.copy(s.center).applyMatrix4(it.m.matrixWorld).distanceTo(eye) - s.radius); }
  items.sort((a, b) => dist.get(a)! - dist.get(b)!);
  let total = 0; const keep: Item[] = [];
  for (const it of items) { const n = it.tris * it.copies; if (total + n > limit) { skipped++; continue; } total += n; keep.push(it); }
  const pos = new Float32Array(total * 9), nor = new Uint32Array(total * 3), uv = new Uint32Array(total * 3), mat = new Uint32Array(total), materials: THREE.Material[] = [], ids = new Map<THREE.Material, number>();
  let t = 0, work = 0; const W = new THREE.Matrix4(), N3 = new THREE.Matrix3(), I = new THREE.Matrix4();
  for (const it of keep) {
    let id = ids.get(it.mat); if (id === undefined) { id = materials.length; ids.set(it.mat, id); materials.push(it.mat); }
    const g = it.m.geometry, P = g.attributes.position as THREE.BufferAttribute, Q = g.attributes.normal as THREE.BufferAttribute | undefined, T = g.attributes.uv as THREE.BufferAttribute | undefined, X = g.index, from = g.drawRange.start;
    for (let k = 0; k < it.copies; k++) {
      W.copy(it.m.matrixWorld); if ((it.m as any).isInstancedMesh) { (it.m as THREE.InstancedMesh).getMatrixAt(k, I); W.multiply(I); }
      const e = W.elements; N3.getNormalMatrix(W); const n = N3.elements;
      for (let i = 0; i < it.tris; i++, t++) {
        mat[t] = id;
        for (let j = 0; j < 3; j++) {
          const v = X ? X.getX(from + i * 3 + j) : from + i * 3 + j, x = P.getX(v), y = P.getY(v), z = P.getZ(v), o = t * 9 + j * 3;
          pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          if (Q) { const a = Q.getX(v), b = Q.getY(v), d = Q.getZ(v); nor[t * 3 + j] = packNormal(n[0] * a + n[3] * b + n[6] * d, n[1] * a + n[4] * b + n[7] * d, n[2] * a + n[5] * b + n[8] * d); }
          if (T) uv[t * 3 + j] = (half(clampH(T.getX(v))) | (half(clampH(T.getY(v))) << 16)) >>> 0;
        }
        if (!Q) { const o = t * 9, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2]; nor[t * 3] = nor[t * 3 + 1] = nor[t * 3 + 2] = packNormal(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx); }
      }
      work += it.tris; if (work > 120000) { work = 0; await pause(); }
    }
  }
  return { mesh: { pos, nor, uv, mat }, materials, count: total, skipped };
}
