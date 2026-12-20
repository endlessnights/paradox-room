/** Builds the BVH of the path tracer and packs the triangles in leaf order. */
import { serve } from './call';
import { buildBvh } from '../tracer/bvh';
export interface TraceMesh { pos: Float32Array; nor: Uint32Array; uv: Uint32Array; mat: Uint32Array }
export interface TraceScene { nodes: ArrayBuffer; tris: ArrayBuffer; attrs: ArrayBuffer; count: number; depth: number }

serve<TraceMesh, TraceScene>(({ pos, nor, uv, mat }) => {
  const b = buildBvh(pos), n = b.order.length, tris = new ArrayBuffer(Math.max(1, n) * 48), F = new Float32Array(tris), U = new Uint32Array(tris), attrs = new Uint32Array(Math.max(1, n) * 4);
  for (let i = 0; i < n; i++) {
    const t = b.order[i], p = t * 9, o = i * 12, q = t * 3;
    F[o] = pos[p]; F[o + 1] = pos[p + 1]; F[o + 2] = pos[p + 2]; U[o + 3] = nor[q];
    F[o + 4] = pos[p + 3] - pos[p]; F[o + 5] = pos[p + 4] - pos[p + 1]; F[o + 6] = pos[p + 5] - pos[p + 2]; U[o + 7] = nor[q + 1];
    F[o + 8] = pos[p + 6] - pos[p]; F[o + 9] = pos[p + 7] - pos[p + 1]; F[o + 10] = pos[p + 8] - pos[p + 2]; U[o + 11] = nor[q + 2];
    attrs[i * 4] = uv[q]; attrs[i * 4 + 1] = uv[q + 1]; attrs[i * 4 + 2] = uv[q + 2]; attrs[i * 4 + 3] = mat[t];
  }
  return [{ nodes: b.nodes, tris, attrs: attrs.buffer, count: b.count, depth: b.depth }, [b.nodes, tris, attrs.buffer]];
});
