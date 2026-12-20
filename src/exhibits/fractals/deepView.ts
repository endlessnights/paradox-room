/** The Mandelbrot set at any depth: pixels are small distances from one exactly known orbit, iterated on the graphics chip in portions. */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { Field2D, type Pass } from '../../visual/field2d';
import { WorkerClient } from '../../workers/call';
import { BAIL, fromNum, toNum } from '../../science/deepZoom';
import type { FractalAnswer, FractalRequest } from '../../workers/fractals.worker';
import type { Wheel } from './common';

const { Fn, If, Loop, Break, uniform, vec2, vec3, vec4, ivec2, float, int, abs, max, log, log2, mix, select, normalize, dot, smoothstep } = TSL;
const ROW = 1024, ROWS = 16, CHUNK = 48;
export interface View { x: bigint; y: bigint; r: number }
/** Half height of the deepest picture: below this the distances between pixels leave the range of 32-bit numbers. */
export const DEEPEST = 1e-30;
export const WIDEST = 1.7;

export class DeepView {
  readonly view: View = { x: fromNum(-0.6), y: 0n, r: 1.25 };
  target: { x: bigint; y: bigint } | null = null; detail = 1; limit = 1000; busy = true;
  readonly image: Field2D; readonly state: Field2D; readonly aspect: number;
  readonly bands = uniform(2.2); readonly shift = uniform(0); readonly relief = uniform(0.6);
  private zoomU = uniform(1); private shiftU = uniform(new THREE.Vector2()); private off = uniform(new THREE.Vector2()); private r = uniform(1); private jit = uniform(new THREE.Vector2()); private len = uniform(1, 'int'); private cap = uniform(500, 'int'); private k = uniform(0);
  private clear: Pass; private step: Pass; private resolve: Pass; private orbit: THREE.DataTexture; private ref: { x: bigint; y: bigint; n: number; escaped: boolean; max: number } | null = null;
  private worker = new WorkerClient<FractalRequest, FractalAnswer>(() => new Worker(new URL('../../workers/fractals.worker.ts', import.meta.url), { type: 'module' }));
  private job: (View & { done: number; max: number }) | null = null; private shown: View | null = null; private samples = 0; private stale = true; private dead = false;

  constructor(renderer: THREE.WebGPURenderer, readonly w: number, readonly h: number, wheel: Wheel) {
    this.aspect = w / h; this.state = new Field2D(renderer, w, h, { type: 'float' }); this.image = new Field2D(renderer, w, h); const t = (this.orbit = new THREE.DataTexture(new Float32Array(ROW * ROWS * 4), ROW, ROWS, THREE.RGBAFormat, THREE.FloatType)); t.needsUpdate = true; const orbit = TSL.texture(t);
    this.clear = this.state.pass(() => vec4(0, 0, 0, 0));
    this.step = this.state.pass((s) => Fn(() => {
      const q = s.at(0, 0).toVar(); If(q.z.greaterThanEqual(0), () => {
        const d = this.off.add(s.uv.add(this.jit).mul(2).sub(1).mul(vec2(this.aspect, 1)).mul(this.r)).toVar(), z = q.xy.toVar(), m = int(q.z).toVar(), n = int(q.w).toVar(), out = float(-1).toVar();
        Loop({ start: int(0), end: int(CHUNK), type: 'int', condition: '<' }, () => {
          If(n.greaterThanEqual(this.cap), () => { out.assign(-2); Break(); });
          const Z = orbit.load(ivec2(m.mod(int(ROW)), m.div(int(ROW)))).toVar(); z.assign(vec2(Z.x.mul(z.x).sub(Z.y.mul(z.y)), Z.x.mul(z.y).add(Z.y.mul(z.x))).mul(2).add(vec2(z.x.mul(z.x).sub(z.y.mul(z.y)), z.x.mul(z.y).mul(2))).add(d)); m.addAssign(1); n.addAssign(1);
          const u = Z.zw.add(z).toVar(), r2 = dot(u, u).toVar(); If(r2.greaterThan(BAIL), () => { out.assign(float(n).add(1).sub(log2(log2(r2).mul(0.5)))); Break(); });
          If(max(abs(u.x), abs(u.y)).lessThan(max(abs(z.x), abs(z.y))).or(m.greaterThanEqual(this.len.sub(1))), () => { z.assign(u); m.assign(0); });
        });
        If(out.greaterThan(-0.5), () => { q.assign(vec4(0, 0, -1, out)); }).ElseIf(out.lessThan(-1.5), () => { q.assign(vec4(0, 0, -2, 0)); }).Else(() => { q.assign(vec4(z, float(m), float(n))); });
      }); return q;
    })());
    const S = this.state.access();
    this.resolve = this.image.pass((s) => Fn(() => {
      const c = S.at(0, 0).toVar(), inside = c.z.greaterThan(-1.5).and(c.z.lessThan(-0.5)), mu = c.w, at = (x: number, y: number) => { const q = S.at(x, y); return select(q.z.equal(-1), q.w, mu); };
      const g = vec2(at(1, 0).sub(at(-1, 0)), at(0, 1).sub(at(0, -1))).mul(0.5).toVar(), l = dot(g, g).sqrt().toVar(), n = g.div(l.add(0.35)), lit = dot(n, normalize(vec2(-0.6, 0.8))).mul(this.relief).mul(0.55).add(1), e = log(mu.add(5)).mul(this.bands).add(this.shift), col = wheel.at(e).mul(lit).mul(mix(float(1), smoothstep(60, 2, l), 0.3));
      return vec4(mix(s.at(0, 0).rgb, select(inside, col, vec3(0.0008, 0.001, 0.0016)), this.k), 1);
    })());
  }
  /** Colour for a position 0..1 on the panel. */
  colour(uv: N): N { const p = uv.sub(0.5).mul(this.zoomU).add(this.shiftU).add(0.5).toVar(), e = abs(p.sub(0.5)), edge = smoothstep(0.5, 0.499, e.x).mul(smoothstep(0.5, 0.499, e.y)); return mix(vec3(0.004, 0.008, 0.02), this.image.sample(p.clamp(0.0005, 0.9995)).rgb, edge); }
  /** Point of the plane under a position -1..1 on the panel. */
  at(u: number, v: number): { x: bigint; y: bigint } { return { x: this.view.x + fromNum(u * this.view.r * this.aspect), y: this.view.y + fromNum(v * this.view.r) }; }
  /** Position -1..1 of a point on the panel. */
  where(x: bigint, y: bigint): [number, number] { return [toNum(x - this.view.x) / this.view.r / this.aspect, toNum(y - this.view.y) / this.view.r]; }
  /** Zooms by a factor around a position on the panel. Returns false at a limit. */
  zoom(f: number, u = 0, v = 0): boolean { const r = THREE.MathUtils.clamp(this.view.r * f, DEEPEST, WIDEST), ok = r !== this.view.r, p = this.at(u, v); this.view.r = r; this.view.x = p.x - fromNum(u * r * this.aspect); this.view.y = p.y - fromNum(v * r); this.hold(); return ok; }
  pan(du: number, dv: number): void { this.view.x -= fromNum(du * this.view.r * this.aspect); this.view.y -= fromNum(dv * this.view.r); this.hold(); }
  /** The middle stays near the set. */
  hold(): void { const c = (a: bigint, m: number) => { const l = fromNum(m); return a > l ? l : a < -l ? -l : a; }; this.view.x = c(this.view.x, 2.2); this.view.y = c(this.view.y, 1.6); }
  recolour(): void { this.stale = true; }
  get magnification(): number { return 1.25 / this.view.r; }
  get wanted(): number { const d = Math.max(0, Math.log10(1.25 / this.view.r)); return Math.round(THREE.MathUtils.clamp((420 + 190 * d) * this.detail, 60, ROW * ROWS - 8)); }
  private same(a: View, b: View): boolean { return a.r === b.r && a.x === b.x && a.y === b.y; }
  private place(): void { const s = this.shown ?? this.view, v = this.view; this.zoomU.value = Math.min(1e6, v.r / s.r); const d = (a: bigint, b: bigint, k: number) => THREE.MathUtils.clamp(toNum(a - b) / (2 * s.r * k), -10, 10); (this.shiftU.value as THREE.Vector2).set(d(v.x, s.x, this.aspect), d(v.y, s.y, 1)); }
  private ask(max: number): void {
    if (this.worker.busy || this.dead) return; const v = { ...this.view }, t = this.target && Math.max(Math.abs(toNum(this.target.x - v.x)), Math.abs(toNum(this.target.y - v.y))) < v.r * 100 ? this.target : undefined;
    void this.worker.run({ x: v.x, y: v.y, r: v.r, aspect: this.aspect, max, hint: t }).then((a) => { if (this.dead) return; (this.orbit.image.data as Float32Array).set(a.z.subarray(0, ROW * ROWS * 4)); this.orbit.needsUpdate = true; this.len.value = a.n; this.ref = a; this.job = null; }, () => undefined);
  }
  /** One frame. `chunks` portions of iterations; `smoothness` = pictures averaged when nothing moves. */
  update(chunks: number, smoothness: number): void {
    const v = this.view, max = (this.limit = this.wanted), R = this.ref, far = R ? Math.max(Math.abs(toNum(v.x - R.x)), Math.abs(toNum(v.y - R.y))) / v.r : Infinity;
    if (!R || far > 1500 || (R.max < max && !R.escaped) || (R.escaped && R.n < max * 0.5 && R.max < max)) this.ask(Math.min(ROW * ROWS - 4, Math.round(max * 1.25)));
    this.place(); if (!R || far > 1e6) return;
    if (!this.job) {
      const moved = !this.shown || !this.same(this.shown, v) || this.stale; if (!moved && this.samples >= smoothness) { this.busy = false; return; } this.busy = true; if (moved) this.samples = 0; this.stale = false;
      this.job = { x: v.x, y: v.y, r: v.r, done: 0, max }; const i = this.samples, h = (b: number) => { let f = 1, o = 0, k = i; while (k > 0) { f /= b; o += f * (k % b); k = Math.floor(k / b); } return o; }; (this.jit.value as THREE.Vector2).set(((i ? h(2) : 0.5) - 0.5) / this.w, ((i ? h(3) : 0.5) - 0.5) / this.h); this.state.run(this.clear);
    }
    const j = this.job; (this.off.value as THREE.Vector2).set(toNum(j.x - R.x), toNum(j.y - R.y)); this.r.value = j.r; this.cap.value = j.max; const n = Math.min(chunks, Math.ceil((j.max - j.done) / CHUNK) + 1); this.state.run(this.step, n); j.done += n * CHUNK;
    if (j.done > j.max) { this.k.value = 1 / (this.samples + 1); this.image.run(this.resolve); this.samples++; this.shown = { x: j.x, y: j.y, r: j.r }; this.job = null; this.place(); }
  }
  dispose(): void { this.dead = true; this.worker.dispose(); this.state.dispose(); this.image.dispose(); this.orbit.dispose(); }
}
