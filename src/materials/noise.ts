import { TSL, type N } from '../rendering/tsl';
const { Fn, vec2, vec3, float, fract, sin, dot, floor, mix, uint, uvec2, mod } = TSL;

/** PCG hash of integer lattice points: identical on every GPU vendor. */
export const hash22 = Fn(([p]: N[]) => {
  const v = uvec2(p.add(32768.0)).toVar();
  v.assign(v.mul(uint(1664525)).add(uint(1013904223)));
  v.x.addAssign(v.y.mul(uint(1664525)));
  v.y.addAssign(v.x.mul(uint(1664525)));
  v.assign(v.bitXor(v.shiftRight(uvec2(16, 16))));
  v.x.addAssign(v.y.mul(uint(1664525)));
  v.y.addAssign(v.x.mul(uint(1664525)));
  v.assign(v.bitXor(v.shiftRight(uvec2(16, 16))));
  return vec2(v).mul(1 / 4294967296);
}).setLayout({ name: 'pr_hash22', type: 'vec2', inputs: [{ name: 'p', type: 'vec2' }] });

/** Tileable gradient noise, `period` in cells. Output about -1..1. */
export const pnoise = Fn(([p, period]: N[]) => {
  const i = floor(p).toVar(), f = fract(p).toVar();
  const u = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10));
  const g = (o: N) => {
    const a = hash22(mod(i.add(o), period)).x.mul(6.2831853);
    return dot(vec2(a.cos(), a.sin()), f.sub(o));
  };
  return mix(mix(g(vec2(0, 0)), g(vec2(1, 0)), u.x), mix(g(vec2(0, 1)), g(vec2(1, 1)), u.x), u.y).mul(1.5);
}).setLayout({ name: 'pr_pnoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }, { name: 'period', type: 'vec2' }] });

/** Tileable fBm built from pnoise. */
export const pfbm = (p: N, period: number | N, octaves = 5, gain = 0.5): N => {
  let sum: N = float(0), amp = 1, norm = 0, q = p, per: N = typeof period === 'number' ? vec2(period) : period;
  for (let o = 0; o < octaves; o++) {
    sum = sum.add(pnoise(q.add(o * 17), per).mul(amp));
    norm += amp; amp *= gain; q = q.mul(2); per = per.mul(2);
  }
  return sum.div(norm * 0.8);
};

/** Tileable cellular noise: x = F1 distance, y = F2 - F1, z = cell id. */
export const pcell = Fn(([p, period]: N[]) => {
  const i = floor(p).toVar(), f = fract(p).toVar();
  const f1 = float(9).toVar(), f2 = float(9).toVar(), id = float(0).toVar();
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const o = vec2(x, y);
    const h = hash22(mod(i.add(o), period)).toVar();
    const d = o.add(h).sub(f).length().toVar();
    TSL.If(d.lessThan(f1), () => { f2.assign(f1); f1.assign(d); id.assign(h.x); }).ElseIf(d.lessThan(f2), () => { f2.assign(d); });
  }
  return vec3(f1, f2.sub(f1), id);
}).setLayout({ name: 'pr_pcell', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }, { name: 'period', type: 'vec2' }] });

export const hash11 = (x: N): N => fract(sin(x.mul(127.1)).mul(43758.5453));
