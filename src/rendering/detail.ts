/**
 * Level of detail by visible size. An exhibit is built from many separate parts; seen from the far
 * end of the museum a screw covers less than a pixel, so it is left out. The polished floor gets a
 * coarser selection still, because its reflection is blurred. Parts are switched through layers,
 * which leaves `visible` to the exhibits themselves.
 */
import * as THREE from 'three/webgpu';
import type { Entry, Scheduler } from '../scheduler/scheduler';

/** Layer 1: exhibits. Layer 6: parts that the floor does not need to reflect. */
export const EXHIBIT = 1, UNREFLECTED = 6;
const ON = 1 << EXHIBIT, DIM = 1 << UNREFLECTED;

interface Part { o: THREE.Mesh; r: number; area: number; state: 0 | 1 | 2 }
/** Surface of a mesh in square metres, from an even sample of its triangles. */
export function surfaceArea(g: THREE.BufferGeometry, samples = 600): number {
  const P = g.attributes.position, X = g.index, n = Math.floor((X ? X.count : P.count) / 3), step = Math.max(1, Math.floor(n / samples)), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let sum = 0, k = 0;
  for (let i = 0; i < n; i += step, k++) { const v = (j: number) => (X ? X.getX(i * 3 + j) : i * 3 + j); a.fromBufferAttribute(P, v(0)); b.fromBufferAttribute(P, v(1)).sub(a); c.fromBufferAttribute(P, v(2)).sub(a); sum += b.cross(c).length() / 2; }
  return k ? (sum * n) / k : 0;
}
/**
 * 2 = drawn and reflected, 1 = drawn only, 0 = too small to see. A part counts by its reach and by the
 * pixels it covers: a set of thin wires spans a metre and yet vanishes. `pixel` is the size of one pixel at one metre.
 */
export function detailState(radius: number, area: number, distance: number, pixel: number, prev: 0 | 1 | 2 = 2): 0 | 1 | 2 {
  const u = Math.max(0.3, distance) * pixel, reach = radius / u, cover = area / 4 / (u * u), h = (inside: boolean) => (inside ? 0.8 : 1);
  return reach < 2.4 * h(prev > 0) || cover < 22 * h(prev > 0) ? 0 : reach < 7 * h(prev > 1) || cover < 160 * h(prev > 1) ? 1 : 2;
}

export class DetailCuller {
  private parts = new Map<Entry, Part[]>(); private frame = 0;
  /** Above 1 parts are dropped earlier; raised on weak machines. */
  bias = 1;
  private collect(e: Entry): Part[] {
    const out: Part[] = [], add = (root: THREE.Object3D) => root.traverse((x) => {
      const o = x as THREE.Mesh; if (!o.isMesh || !o.geometry || !(o.layers.mask & ON)) return;
      const free = !o.frustumCulled || (o as any).isInstancedMesh || (o.geometry as any).isInstancedBufferGeometry || !!(o.material as any)?.positionNode || !!(o.material as any)?.vertexNode;
      if (free) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const r = o.geometry.boundingSphere!.radius; if (Number.isFinite(r) && r > 0) { const glow = !!(o.material as any)?.emissiveNode || (o.material as any)?.isMeshBasicNodeMaterial; out.push({ o, r, area: surfaceArea(o.geometry) * (glow ? 4 : 1), state: 2 }); }
    });
    add(e.exp.root); return out;
  }
  private put(p: Part, state: 0 | 1 | 2): void { if (p.state === state) return; p.state = state; p.o.layers.mask = (p.o.layers.mask & ~(ON | DIM)) | (state === 2 ? ON : state === 1 ? DIM : 0); }
  update(s: Scheduler, fov: number, height: number): void {
    const pixel = ((2 * Math.tan((fov * Math.PI) / 360)) / Math.max(200, height)) * this.bias, n = ++this.frame;
    s.entries.forEach((e, i) => {
      if ((n + i) % 10 || !e.exp.ready || !e.exp.root.visible || e.exp.annex.length) return;
      let list = this.parts.get(e); if (!list) this.parts.set(e, (list = this.collect(e)));
      let d = e.distance; for (const v of s.viewpoints) d = Math.min(d, Math.max(0, v.distanceTo(e.center) - e.radius)); if (e.forced) d = 0;
      for (const p of list) { const m = p.o.matrixWorld.elements, k = Math.sqrt(Math.max(m[0] * m[0] + m[1] * m[1] + m[2] * m[2], m[4] * m[4] + m[5] * m[5] + m[6] * m[6], m[8] * m[8] + m[9] * m[9] + m[10] * m[10])); this.put(p, d < 3 ? 2 : detailState(p.r * k, p.area * k * k, d, pixel, p.state)); }
    });
  }
  /** Everything back, for large stills and for path tracing. */
  restore(): void { for (const l of this.parts.values()) for (const p of l) this.put(p, 2); }
}
