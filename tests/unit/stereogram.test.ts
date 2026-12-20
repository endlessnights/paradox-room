import { describe, expect, it } from 'vitest';
import { autostereogram, depthMap, link, model, separation, strip } from '../../src/science/stereogram';

const W = 700, H = 24, period = 90, mu = 1 / 3, E = 2 * period;
/** Shift at which the neighbourhood of x matches best, as an eye would find it. */
const disparity = (img: Uint32Array, x: number): number => { let best = 0, at = 0; for (let s = 50; s <= 110; s++) { let n = 0, hit = 0; const l = x - (s >> 1); for (let y = 0; y < H; y++) for (let d = -12; d <= 12; d++) { const a = l + d; if (a < 0 || a + s >= W) continue; n++; if (img[y * W + a] === img[y * W + a + s]) hit++; } if (n && hit / n > best) { best = hit / n; at = s; } } return at; };

describe('autostereogram', () => {
  it('hides exactly the depth it was given', () => {
    const z = new Float32Array(W * H), img = new Uint32Array(W * H); for (let y = 0; y < H; y++) for (let x = 230; x < 470; x++) z[y * W + x] = 0.7; autostereogram(z, W, H, period, mu, strip('colour', period, H, 1), img);
    expect(disparity(img, 130)).toBe(separation(0, E, mu)); expect(disparity(img, 350)).toBe(separation(0.7, E, mu)); expect(disparity(img, 580)).toBe(separation(0, E, mu)); expect(separation(0.7, E, mu)).toBeLessThan(separation(0, E, mu) - 5);
  });
  it('keeps nearly every pair equal in a real scene', () => {
    const w = 800, h = 300, z = depthMap(model('knot'), w, h, 0.6, 0.2), img = new Uint32Array(w * h), same = new Int32Array(w); autostereogram(z, w, h, 70, mu, strip('colour', 70, h, 1), img); let n = 0, ok = 0; for (let y = 0; y < h; y++) { link(z, y * w, w, 140, mu, same); for (let x = 0; x < w; x++) if (same[x] !== x) { n++; if (img[y * w + x] === img[y * w + same[x]]) ok++; } } expect(ok / n).toBeGreaterThan(0.985);
  });
  it('drops constraints for points one eye cannot see', () => {
    const z = new Float32Array(W); z.fill(1, 300, 400); const same = new Int32Array(W); link(z, 0, W, E, mu, same); const far = separation(0, E, mu); let cut = 0, kept = 0; for (let x = 270; x < 300; x++) { const l = x - (far >> 1); if (same[l] === l + far) kept++; else cut++; } expect(cut).toBeGreaterThan(5); expect(kept).toBeGreaterThan(0);
    for (let x = 0; x < W; x++) expect(same[x]).toBeGreaterThanOrEqual(x);
  });
  it('draws every model inside the picture', () => {
    for (const k of ['knot', 'heart', 'dino', 'tesseract', 'text']) { const d = depthMap(model(k, 1), 320, 180, 0.6, 0.2); let n = 0, edge = 0; d.forEach((v, i) => { if (v > 0) { n++; const x = i % 320, y = Math.floor(i / 320); if (x === 0 || y === 0 || x === 319 || y === 179) edge++; } }); expect(n).toBeGreaterThan(2500); expect(edge).toBe(0); expect(Math.max(...d)).toBeLessThanOrEqual(1); }
  });
});
