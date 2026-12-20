import { fresnel, makeMask, toHalf, windowFor, type Shape } from '../science/diffraction';
import { serve } from './call';

export interface DiffractionRequest { shape: Shape; a: number; gap: number; z: number; waves: { nm: number; rgb: [number, number, number] }[]; n: number; out: number }
export interface DiffractionResult { pixels: Uint16Array<ArrayBuffer>; row: Float32Array<ArrayBuffer>; mask: Uint8Array<ArrayBuffer>; maskN: number; maskSize: number; win: number; out: number; ms: number }

/** Picture on the screen as RGBA half floats, brightest point = 1, plus the cut through the middle. */
serve<DiffractionRequest, DiffractionResult>((q) => {
  const t0 = performance.now(), m = makeMask(q.shape, q.a, q.gap, q.n), mean = q.waves.reduce((s, w) => s + w.nm, 0) / q.waves.length, win = windowFor(m, q.z, mean), N = q.out, rgb = new Float32Array(N * N * 3);
  for (const w of q.waves) { const p = fresnel(m, q.z, w.nm, win, N); for (let i = 0; i < p.length; i++) { rgb[i * 3] += p[i] * w.rgb[0]; rgb[i * 3 + 1] += p[i] * w.rgb[1]; rgb[i * 3 + 2] += p[i] * w.rgb[2]; } }
  let top = 1e-12; for (const v of rgb) if (v > top) top = v; const pixels = new Uint16Array(N * N * 4), row = new Float32Array(N), one = toHalf(1), mid = N >> 1;
  for (let i = 0; i < N * N; i++) { for (let c = 0; c < 3; c++) pixels[i * 4 + c] = toHalf(rgb[i * 3 + c] / top); pixels[i * 4 + 3] = one; }
  let peak = 1e-12; for (let i = 0; i < N; i++) { const k = (mid * N + i) * 3; row[i] = rgb[k] + rgb[k + 1] + rgb[k + 2]; peak = Math.max(peak, row[i]); } for (let i = 0; i < N; i++) row[i] /= peak;
  const M = 96, mask = new Uint8Array(M * M); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) mask[j * M + i] = 255 * m.data[Math.floor(((j + 0.5) / M) * q.n) * q.n + Math.floor(((i + 0.5) / M) * q.n)];
  return [{ pixels, row, mask, maskN: M, maskSize: m.size, win, out: N, ms: performance.now() - t0 }, [pixels.buffer, row.buffer, mask.buffer]];
});
