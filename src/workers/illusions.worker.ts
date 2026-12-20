/** Heavy computations of the hall of illusions. */
import { serve } from './call';
import { facePatch } from '../science/faceSdf';
import { hull, SETS, surfaceNets } from '../science/visualHull';
import { autostereogram, depthMap, model, strip, type Mesh3, type Pattern } from '../science/stereogram';

export interface StereoReq { op: 'stereo'; w: number; h: number; kind: string; view: 'stereo' | 'depth' | 'object'; yaw: number; pitch: number; t: number; period: number; mu: number; pattern: Pattern; dot: number; buffer?: ArrayBuffer }
export type Req = { op: 'face'; rings: number; segs: number } | { op: 'hull'; set: string; n: number } | StereoReq;
let mesh: Mesh3 | null = null, meshKey = '', tile: Uint32Array = new Uint32Array(0), tileKey = '', z = new Float32Array(0);
function stereo(r: StereoReq): { buffer: ArrayBuffer; ms: number } {
  const t0 = performance.now(), { w, h } = r, mk = r.kind === 'tesseract' ? `t${r.t}` : r.kind; if (mk !== meshKey || !mesh) { mesh = model(r.kind, r.t); meshKey = mk; } if (z.length !== w * h) z = new Float32Array(w * h); depthMap(mesh, w, h, r.yaw, r.pitch, 0.84, z);
  const buf = r.buffer && r.buffer.byteLength === w * h * 4 ? r.buffer : new ArrayBuffer(w * h * 4), out = new Uint32Array(buf);
  if (r.view === 'stereo') { const tk = `${r.pattern}/${r.period}/${r.dot}/${h}`; if (tk !== tileKey) { tile = strip(r.pattern, r.period, h, r.dot); tileKey = tk; } autostereogram(z, w, h, r.period, r.mu, tile, out); }
  else if (r.view === 'depth') for (let i = 0; i < out.length; i++) { const v = z[i] > 0 ? Math.min(255, 40 + z[i] * 215) : 14; out[i] = ((255 << 24) | (v << 16) | (v << 8) | v) >>> 0; }
  else for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, c = z[i]; if (!c) { const g = 22 + 14 * (y / h); out[i] = ((255 << 24) | ((g + 12) << 16) | ((g + 4) << 8) | g) >>> 0; continue; } const k = 2.1 / (0.84 * h * 0.36), gx = (x > 0 && z[i - 1] > c - 0.05 ? c - z[i - 1] : x < w - 1 && z[i + 1] ? z[i + 1] - c : 0) / k, gy = (y > 0 && z[i - w] > c - 0.05 ? c - z[i - w] : y < h - 1 && z[i + w] ? z[i + w] - c : 0) / k, l = Math.hypot(gx, gy, 1), d = Math.max(0, (-gx * 0.45 + gy * 0.6 + 0.66) / l), s = Math.pow(Math.max(0, (-gx * 0.25 + gy * 0.34 + 0.9) / l), 40), f = (b: number) => Math.min(255, 255 * Math.pow(b * (0.1 + 0.9 * d) + s * 0.35, 0.4545)); out[i] = ((255 << 24) | (f(0.08) << 16) | (f(0.22) << 8) | f(0.62)) >>> 0; }
  return { buffer: buf, ms: performance.now() - t0 };
}
serve<Req, any>((r) => {
  if (r.op === 'face') { const f = facePatch(r.rings, r.segs); return [f, [f.pos.buffer, f.nor.buffer, f.ao.buffer, f.idx.buffer, f.rim.buffer]]; }
  if (r.op === 'stereo') { const s = stereo(r); return [s, [s.buffer]]; }
  const h = hull(SETS[r.set], r.n), m = surfaceNets(h.field, h.n); return [{ ...m, cover: h.cover }, [m.pos.buffer, m.nor.buffer, m.idx.buffer]];
});
