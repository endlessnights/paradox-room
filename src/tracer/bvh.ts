/**
 * Bounding volume hierarchy for the software path tracer. Pure arrays, no three.js, runs in a worker.
 * Node = 8 words: min.xyz (f32), a (u32), max.xyz (f32), b (u32). Leaf when b > 0: triangles a .. a+b-1.
 * Inner node when b = 0: children a and a+1.
 */
export interface Bvh { nodes: ArrayBuffer; order: Uint32Array; count: number; depth: number }
const BINS = 14, LEAF = 4;

export function buildBvh(pos: Float32Array): Bvh {
  const n = pos.length / 9, box = new Float32Array(n * 6), cen = new Float32Array(n * 3), order = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    order[i] = i; const p = i * 9, b = i * 6;
    for (let k = 0; k < 3; k++) { const a0 = pos[p + k], a1 = pos[p + 3 + k], a2 = pos[p + 6 + k], lo = Math.min(a0, a1, a2), hi = Math.max(a0, a1, a2); box[b + k] = lo; box[b + 3 + k] = hi; cen[i * 3 + k] = (lo + hi) * 0.5; }
  }
  const buf = new ArrayBuffer(Math.max(1, 2 * n) * 32), F = new Float32Array(buf), U = new Uint32Array(buf);
  let used = 1, deepest = 0;
  const cnt = new Uint32Array(BINS), bb = new Float32Array(BINS * 6), rightArea = new Float32Array(BINS), rightN = new Uint32Array(BINS);
  const bounds = (node: number, from: number, to: number) => {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = from; i < to; i++) { const b = order[i] * 6; if (box[b] < x0) x0 = box[b]; if (box[b + 1] < y0) y0 = box[b + 1]; if (box[b + 2] < z0) z0 = box[b + 2]; if (box[b + 3] > x1) x1 = box[b + 3]; if (box[b + 4] > y1) y1 = box[b + 4]; if (box[b + 5] > z1) z1 = box[b + 5]; }
    const o = node * 8; F[o] = x0; F[o + 1] = y0; F[o + 2] = z0; F[o + 4] = x1; F[o + 5] = y1; F[o + 6] = z1;
  };
  const area = (a: number, b: number, c: number) => a * b + b * c + c * a;
  bounds(0, 0, n);
  const stack = [0, 0, n, 1];
  while (stack.length) {
    const depth = stack.pop()!, to = stack.pop()!, from = stack.pop()!, node = stack.pop()!, o = node * 8, size = to - from;
    if (depth > deepest) deepest = depth;
    const leaf = () => { U[o + 3] = from; U[o + 7] = size; };
    if (size <= 2 || depth > 58) { leaf(); continue; }
    let c0 = [Infinity, Infinity, Infinity], c1 = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) { const c = order[i] * 3; for (let k = 0; k < 3; k++) { const v = cen[c + k]; if (v < c0[k]) c0[k] = v; if (v > c1[k]) c1[k] = v; } }
    const whole = area(F[o + 4] - F[o], F[o + 5] - F[o + 1], F[o + 6] - F[o + 2]) || 1e-12;
    let best = Infinity, axis = -1, cut = 0;
    for (let k = 0; k < 3; k++) {
      const ext = c1[k] - c0[k]; if (ext < 1e-7) continue;
      // on very large nodes only the longest axis is examined, which costs little quality
      if (size > 200000 && ext < Math.max(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2])) continue;
      cnt.fill(0); for (let i = 0; i < BINS; i++) { const q = i * 6; bb[q] = bb[q + 1] = bb[q + 2] = Infinity; bb[q + 3] = bb[q + 4] = bb[q + 5] = -Infinity; }
      const s = (BINS * 0.99999) / ext, base = c0[k];
      for (let i = from; i < to; i++) {
        const t = order[i], j = ((cen[t * 3 + k] - base) * s) | 0, q = j * 6, b = t * 6; cnt[j]++;
        if (box[b] < bb[q]) bb[q] = box[b]; if (box[b + 1] < bb[q + 1]) bb[q + 1] = box[b + 1]; if (box[b + 2] < bb[q + 2]) bb[q + 2] = box[b + 2];
        if (box[b + 3] > bb[q + 3]) bb[q + 3] = box[b + 3]; if (box[b + 4] > bb[q + 4]) bb[q + 4] = box[b + 4]; if (box[b + 5] > bb[q + 5]) bb[q + 5] = box[b + 5];
      }
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, m = 0;
      const grow = (q: number) => { x0 = Math.min(x0, bb[q]); y0 = Math.min(y0, bb[q + 1]); z0 = Math.min(z0, bb[q + 2]); x1 = Math.max(x1, bb[q + 3]); y1 = Math.max(y1, bb[q + 4]); z1 = Math.max(z1, bb[q + 5]); };
      for (let j = BINS - 1; j > 0; j--) { if (cnt[j]) grow(j * 6); m += cnt[j]; rightN[j] = m; rightArea[j] = m ? area(x1 - x0, y1 - y0, z1 - z0) : 0; }
      x0 = y0 = z0 = Infinity; x1 = y1 = z1 = -Infinity; m = 0;
      for (let j = 0; j < BINS - 1; j++) { if (cnt[j]) grow(j * 6); m += cnt[j]; if (!m || !rightN[j + 1]) continue; const cost = (area(x1 - x0, y1 - y0, z1 - z0) * m + rightArea[j + 1] * rightN[j + 1]) / whole; if (cost < best) { best = cost; axis = k; cut = j; } }
    }
    let mid: number;
    if (axis < 0) { if (size <= 8) { leaf(); continue; } mid = (from + to) >> 1; }
    else {
      if (size <= LEAF && best + 1.2 >= size) { leaf(); continue; }
      const ext = c1[axis] - c0[axis], s = (BINS * 0.99999) / ext, base = c0[axis]; let i = from, j = to - 1;
      while (i <= j) { if ((((cen[order[i] * 3 + axis] - base) * s) | 0) <= cut) i++; else { const t = order[i]; order[i] = order[j]; order[j] = t; j--; } }
      mid = i; if (mid === from || mid === to) mid = (from + to) >> 1;
    }
    const left = used; used += 2; U[o + 3] = left; U[o + 7] = 0;
    bounds(left, from, mid); bounds(left + 1, mid, to);
    stack.push(left, from, mid, depth + 1, left + 1, mid, to, depth + 1);
  }
  return { nodes: buf.slice(0, used * 32), order, count: used, depth: deepest };
}

/** Closest hit on the CPU; the same walk as in the shader. For tests and for picking the focus. */
export function trace(pos: Float32Array, b: Bvh, o: number[], d: number[], tMax = 1e9): { t: number; tri: number } {
  const F = new Float32Array(b.nodes), U = new Uint32Array(b.nodes), inv = d.map((x) => 1 / (x || 1e-20)), st = [0]; let t = tMax, tri = -1;
  const enter = (i: number) => { const q = i * 8; let lo = 0, hi = t; for (let k = 0; k < 3; k++) { const a = (F[q + k] - o[k]) * inv[k], c = (F[q + 4 + k] - o[k]) * inv[k]; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c)); } return lo <= hi; };
  while (st.length) {
    const i = st.pop()!; if (!enter(i)) continue; const a = U[i * 8 + 3], n = U[i * 8 + 7];
    if (!n) { st.push(a, a + 1); continue; }
    for (let k = a; k < a + n; k++) {
      const p = b.order[k] * 9, e1 = [0, 1, 2].map((j) => pos[p + 3 + j] - pos[p + j]), e2 = [0, 1, 2].map((j) => pos[p + 6 + j] - pos[p + j]);
      const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(det) < 1e-14) continue;
      const s = [0, 1, 2].map((j) => o[j] - pos[p + j]), u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det; if (u < 0 || u > 1) continue;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det; if (v < 0 || u + v > 1) continue;
      const w = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det; if (w > 1e-5 && w < t) { t = w; tri = b.order[k]; }
    }
  }
  return { t, tri };
}
