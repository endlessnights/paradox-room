/**
 * Two-dimensional incompressible flow on the graphics card: staggered grid, semi-Lagrangian transport with cubic
 * interpolation, explicit viscosity, pressure by red-black over-relaxation. Lengths in cells, times in seconds.
 * Texel (i, j) holds u on the left face, v on the lower face, pressure and one carried quantity in the centre.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Field2D, type CellAccess, type Pass } from '../../visual/field2d';

const { uniform, vec2, vec4, float, int, floor, select, If, Fn } = TSL;

export interface FluidSetup {
  w: number; h: number;
  /** Share of solid matter 0..1 around a point given in cells; leave out for an empty box. */
  solid?: (p: N) => N;
  /** Velocity of the solid in cells per second. */
  solidSpeed?: N;
  /** Through-flow from left to right in cells per second; leave out for a closed box. */
  inflow?: (y: N) => N;
  /** 1 where the long walls hold the liquid (no slip), 0 where it slides. */
  stick?: N;
  /** Force on u and v in cells per second squared at a point; `c` is the carried quantity there. */
  force?: (p: N, c: N) => N;
  /** Change of the carried quantity before transport: receives the value, the centre of the cell and the value of neighbours. */
  carry?: (c: N, p: N, s: CellAccess) => N;
  start?: (p: N) => N;
  sweeps?: number;
}
export class Fluid {
  readonly field: Field2D; readonly dt = uniform(1 / 60); readonly nu = uniform(0.1); readonly kappa = uniform(0);
  private move: Pass; private diffuse: Pass; private even: Pass; private odd: Pass; private evenSoft: Pass; private oddSoft: Pass; private project: Pass; private init: Pass; private sweeps: number;
  constructor(renderer: THREE.WebGPURenderer, readonly o: FluidSetup) {
    const f = (this.field = new Field2D(renderer, o.w, o.h, { type: 'float' })), W = o.w, H = o.h, zero = float(0); this.sweeps = o.sweeps ?? 12; const mask = (x: N, y: N) => (o.solid ? o.solid(vec2(x, y)) : zero), us = o.solidSpeed ?? vec2(0, 0), dt = this.dt;
    /** Catmull-Rom lookup without new extremes; `c` picks the component. */
    const cubic = (s: CellAccess, p: N, c: 'x' | 'y' | 'w') => { const q = p.sub(0.5).toVar(), b = floor(q).toVar(), t = q.sub(b).toVar(), i = TSL.ivec2(b).sub(s.ij).toVar(), g = (x: number, y: number) => s.at(i.x.add(x), i.y.add(y))[c]; const cr = (a: N, m: N, n: N, d: N, t1: N) => m.add(t1.mul(0.5).mul(n.sub(a).add(t1.mul(a.mul(2).sub(m.mul(5)).add(n.mul(4)).sub(d).add(t1.mul(m.mul(3).sub(a).sub(n.mul(3)).add(d))))))); const m = [-1, 0, 1, 2].map((y) => [-1, 0, 1, 2].map((x) => g(x, y).toVar())), r = m.map((v) => cr(v[0], v[1], v[2], v[3], t.x).toVar()), lo = m[1][1].min(m[1][2]).min(m[2][1]).min(m[2][2]), hi = m[1][1].max(m[1][2]).max(m[2][1]).max(m[2][2]); return cr(r[0], r[1], r[2], r[3], t.y).clamp(lo, hi); };
    const U = (s: CellAccess, p: N) => s.cell(p.add(vec2(0.5, 0))).x, V = (s: CellAccess, p: N) => s.cell(p.add(vec2(0, 0.5))).y, vel = (s: CellAccess, p: N) => vec2(U(s, p), V(s, p)), back = (s: CellAccess, p: N) => { const a = vel(s, p).toVar(); return p.sub(vel(s, p.sub(a.mul(dt).mul(0.5))).mul(dt)); };
    // Diffusion and forces first, in their own pass: added to the transported value they would amplify ripples one cell wide.
    this.diffuse = f.pass((s) => {
      const x = float(s.ij.x).toVar(), y = float(s.ij.y).toVar(), me = s.at(0, 0).toVar(), e = s.at(1, 0).toVar(), w = s.at(-1, 0).toVar(), n = s.at(0, 1).toVar(), d = s.at(0, -1).toVar(), hold = me.x.mul((o.stick ?? float(1)).mul(-2).add(1)).toVar();
      const lu = e.x.add(w.x).add(select(y.greaterThan(H - 1.5), hold, n.x)).add(select(y.lessThan(0.5), hold, d.x)).sub(me.x.mul(4)), lv = e.y.add(w.y).add(n.y).add(d.y).sub(me.y.mul(4)), k = this.nu.mul(dt);
      let u: N = me.x.add(lu.mul(k)), v: N = me.y.add(lv.mul(k)), c: N = me.w.add(e.w.add(w.w).add(n.w).add(d.w).sub(me.w.mul(4)).mul(this.kappa).mul(dt)).toVar(); if (o.carry) c = o.carry(c, vec2(x, y).add(0.5), s).toVar();
      if (o.force) { u = u.add(o.force(vec2(x, y.add(0.5)), me.w.add(w.w).mul(0.5)).x.mul(dt)); v = v.add(o.force(vec2(x.add(0.5), y), me.w.add(d.w).mul(0.5)).y.mul(dt)); } return vec4(u, v, me.z, c);
    });
    this.move = f.pass((s) => {
      const x = float(s.ij.x).toVar(), y = float(s.ij.y).toVar(), me = s.at(0, 0).toVar(), w = s.at(-1, 0).toVar();
      let u: N = cubic(s, back(s, vec2(x, y.add(0.5))).add(vec2(0.5, 0)), 'x').toVar(), v: N = cubic(s, back(s, vec2(x.add(0.5), y)).add(vec2(0, 0.5)), 'y').toVar(); const c = cubic(s, back(s, vec2(x, y).add(0.5)), 'w').toVar();
      if (o.solid) { u = TSL.mix(u, us.x, mask(x, y.add(0.5))); v = TSL.mix(v, us.y, mask(x.add(0.5), y)); }
      if (o.inflow) { const q = o.inflow(y.add(0.5)); u = select(x.lessThan(1.5), q, select(x.greaterThan(W - 1.5), w.x.max(0), u)); v = select(x.lessThan(0.5), float(0), select(x.greaterThan(W - 1.5), w.y, v)); } else u = select(x.lessThan(0.5), float(0), u); v = select(y.lessThan(0.5), float(0), v); return vec4(u.clamp(-900, 900), v.clamp(-900, 900), me.z, c);
    });
    const open = (x: N, y: N, dx: number, dy: number) => { let k: N = float(1).sub(mask(x.add(0.5 + dx / 2), y.add(0.5 + dy / 2))); if (dx < 0) k = select(x.lessThan(0.5), zero, k); if (dx > 0 && !o.inflow) k = select(x.greaterThan(W - 1.5), zero, k); if (dy < 0) k = select(y.lessThan(0.5), zero, k); if (dy > 0) k = select(y.greaterThan(H - 1.5), zero, k); return k; };
    const relax = (parity: number, omega: number) => f.pass((s) => Fn(() => {
      const me = s.at(0, 0).toVar(); If(s.ij.x.add(s.ij.y).mod(int(2)).equal(int(parity)), () => { const x = float(s.ij.x).toVar(), y = float(s.ij.y).toVar(), a = open(x, y, 1, 0).toVar(), b = open(x, y, -1, 0).toVar(), c = open(x, y, 0, 1).toVar(), d = open(x, y, 0, -1).toVar(), E = s.at(1, 0), Nn = s.at(0, 1), pe = o.inflow ? select(x.greaterThan(W - 1.5), zero, E.z) : E.z; const uE = select(x.greaterThan(W - 1.5), o.inflow ? me.x : zero, E.x), vN = select(y.greaterThan(H - 1.5), zero, Nn.y), div = uE.sub(me.x).add(vN).sub(me.y), sum = a.add(b).add(c).add(d), p = a.mul(pe).add(b.mul(s.at(-1, 0).z)).add(c.mul(Nn.z)).add(d.mul(s.at(0, -1).z)).sub(div).div(sum.max(0.05)); me.z.assign(select(sum.lessThan(0.05), zero, me.z.add(p.sub(me.z).mul(omega)))); }); return me;
    })());
    this.even = relax(0, 1.7); this.odd = relax(1, 1.7); this.evenSoft = relax(0, 1); this.oddSoft = relax(1, 1); // the last rounds without over-relaxation remove the checkerboard
    this.project = f.pass((s) => { const x = float(s.ij.x).toVar(), y = float(s.ij.y).toVar(), me = s.at(0, 0).toVar(); return vec4(me.x.sub(me.z.sub(s.at(-1, 0).z).mul(open(x, y, -1, 0))), me.y.sub(me.z.sub(s.at(0, -1).z).mul(open(x, y, 0, -1))), me.z, me.w); });
    this.init = f.pass((s) => (o.start ? o.start(vec2(s.ij).add(0.5)) : vec4(0))); this.reset();
  }
  /** One time step of `dt` seconds. */
  step(): void { const f = this.field; f.run(this.diffuse); f.run(this.move); for (let i = 0; i < this.sweeps; i++) { const soft = i > this.sweeps - 5; f.run(soft ? this.evenSoft : this.even); f.run(soft ? this.oddSoft : this.odd); } f.run(this.project); }
  reset(): void { this.field.run(this.init, 2); }
  /** Velocity (cells per second) at a point given in cells, for passes of other fields. */
  velocity(s: CellAccess, p: N): N { return vec2(s.cell(p.add(vec2(0.5, 0))).x, s.cell(p.add(vec2(0, 0.5))).y); }
  dispose(): void { this.field.dispose(); }
}
