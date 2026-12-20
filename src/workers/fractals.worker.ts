import { serve } from './call';
import { findReference } from '../science/deepZoom';

export interface FractalRequest { x: bigint; y: bigint; r: number; aspect: number; max: number; hint?: { x: bigint; y: bigint } }
export interface FractalAnswer { x: bigint; y: bigint; n: number; escaped: boolean; max: number; z: Float32Array }

serve<FractalRequest, FractalAnswer>((q) => {
  // pairs of neighbours, so that the shader needs one look-up per step
  const r = findReference(q.x, q.y, q.r, q.aspect, q.max, q.hint), z = new Float32Array(r.n * 4); for (let i = 0; i < r.n; i++) { const j = Math.min(i + 1, r.n - 1); z[i * 4] = r.z[i * 2]; z[i * 4 + 1] = r.z[i * 2 + 1]; z[i * 4 + 2] = r.z[j * 2]; z[i * 4 + 3] = r.z[j * 2 + 1]; }
  return [{ x: r.x, y: r.y, n: r.n, escaped: r.escaped, max: q.max, z }, [z.buffer]];
});
