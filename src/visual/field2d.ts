/**
 * Grid simulation on the GPU (waves, reactions, fluids, cellular automata).
 * Runs as ping-pong fragment passes, so it works the same on WebGPU and on the
 * WebGL 2 fallback.
 *
 *   const f = new Field2D(renderer, 256, 256);
 *   const step = f.pass((s) => s.at(0, 0).add(...));      // s.at(dx, dy) reads a neighbour cell
 *   f.run(step); f.run(step, 4);
 *   material.colorNode = f.sample(uv()).x ...             // smooth lookup for display
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';

const { texture, uv, ivec2, vec2, vec4, int, float, floor } = TSL;

export interface CellAccess {
  /** Value of the neighbour at (dx, dy); numbers or int nodes. */
  at(dx: number | N, dy: number | N): N;
  /** Smooth value at a position in cells (for advection). */
  cell(p: N): N;
  /** Integer cell coordinates (ivec2) and cell centre in cells (vec2). */
  ij: N; xy: N;
  /** 0..1 across the grid. */
  uv: N;
}
export interface FieldOptions { type?: 'half' | 'float'; wrap?: boolean; layers?: number }
export type Pass = { quad: THREE.QuadMesh; material: THREE.NodeMaterial };

export class Field2D {
  /** Texture node that always shows the newest state. */
  readonly tex: N;
  private src: N;
  private a: THREE.RenderTarget; private b: THREE.RenderTarget;
  private passes: Pass[] = [];
  constructor(private renderer: THREE.WebGPURenderer, readonly w: number, readonly h: number, private o: FieldOptions = {}) {
    const mk = () => { const t = new THREE.RenderTarget(w, h, { type: o.type === 'float' ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, magFilter: o.type === 'float' ? THREE.NearestFilter : THREE.LinearFilter, minFilter: o.type === 'float' ? THREE.NearestFilter : THREE.LinearFilter, wrapS: o.wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, wrapT: o.wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, generateMipmaps: false }); t.texture.colorSpace = THREE.NoColorSpace; return t; };
    this.a = mk(); this.b = mk(); this.tex = texture(this.a.texture); this.src = texture(this.a.texture);
  }
  get texture(): THREE.Texture { return this.a.texture; }
  get target(): THREE.RenderTarget { return this.a; }
  /** Cell access for shaders that read this field (also from passes of other fields). */
  access(node: N = this.tex, coord: N = uv()): CellAccess {
    const W = this.w, H = this.h, ij = ivec2(floor(coord.mul(vec2(W, H)))).toVar(), wrap = !!this.o.wrap;
    const fix = (x: N, n: number) => (wrap ? x.add(n).mod(int(n)) : x.clamp(int(0), int(n - 1)));
    const get = (x: N, y: N) => node.load(ivec2(fix(x, W), fix(y, H)));
    return {
      ij, xy: vec2(ij).add(0.5), uv: coord,
      at: (dx, dy) => get(ij.x.add(typeof dx === 'number' ? int(dx) : dx), ij.y.add(typeof dy === 'number' ? int(dy) : dy)),
      cell: (p) => { const q = p.sub(0.5).toVar(), f0 = floor(q).toVar(), f = q.sub(f0).toVar(), i = ivec2(f0).toVar(), m = (x: N, y: N, t: N) => x.mul(float(1).sub(t)).add(y.mul(t)); return m(m(get(i.x, i.y), get(i.x.add(1), i.y), f.x), m(get(i.x, i.y.add(1)), get(i.x.add(1), i.y.add(1)), f.x), f.y); },
    };
  }
  /** Builds an update rule; it returns the new vec4 of the cell. */
  pass(rule: (s: CellAccess) => N): Pass {
    const m = new THREE.NodeMaterial(); m.name = 'field-pass'; m.fragmentNode = vec4(rule(this.access(this.src))); m.depthTest = m.depthWrite = false; (m as any).lights = false; m.fog = false;
    const p = { quad: new THREE.QuadMesh(m), material: m }; this.passes.push(p); return p;
  }
  run(p: Pass, times = 1): void {
    const r = this.renderer, keep = r.getRenderTarget(), mrt = r.getMRT(); r.setMRT(null);
    for (let i = 0; i < times; i++) { this.src.value = this.a.texture; r.setRenderTarget(this.b); p.quad.render(r); const t = this.a; this.a = this.b; this.b = t; }
    this.tex.value = this.a.texture; r.setRenderTarget(keep); r.setMRT(mrt);
  }
  /** Linear lookup, uv in 0..1. Row 0 is at v = 0. Only for half-float fields. */
  sample(p: N): N { return this.tex.sample(p); }
  /** Cell values, row 0 first (`float` fields give numbers, `half` fields raw half floats). Slow: use it rarely. */
  async read(): Promise<Float32Array> {
    const d = (await (this.renderer as any).readRenderTargetPixelsAsync(this.a, 0, 0, this.w, this.h)) as Float32Array; if ((this.renderer.backend as any).isWebGPUBackend) return d;
    const out = new Float32Array(d.length), n = this.w * 4; for (let j = 0; j < this.h; j++) out.set(d.subarray(j * n, (j + 1) * n), (this.h - 1 - j) * n); return out; // WebGL reads bottom up
  }
  /** Replaces the whole state from the CPU: 4 numbers per cell, row 0 first. */
  write(data: Float32Array): void {
    if (!this.up) { const t = new THREE.DataTexture(new Float32Array(this.w * this.h * 4), this.w, this.h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; const n = texture(t), m = new THREE.NodeMaterial(); m.fragmentNode = n.load(ivec2(floor(uv().mul(vec2(this.w, this.h))))); m.depthTest = m.depthWrite = false; this.up = { t, p: { quad: new THREE.QuadMesh(m), material: m } }; this.passes.push(this.up.p); }
    (this.up.t.image.data as Float32Array).set(data); this.up.t.needsUpdate = true; this.run(this.up.p);
  }
  private up: { t: THREE.DataTexture; p: Pass } | null = null;
  dispose(): void { this.a.dispose(); this.b.dispose(); for (const p of this.passes) p.material.dispose(); this.up?.t.dispose(); }
}
