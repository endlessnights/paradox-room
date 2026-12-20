/**
 * Experimental progressive path tracing for stills (WebGPU only).
 *
 * This is ordinary compute-shader tracing on the GPU; the dedicated ray tracing cores of a
 * graphics card are out of reach for a web page. Directly visible surfaces come from a jittered
 * G-buffer with the real materials, transparent things are blended over every sample.
 */
import * as THREE from 'three/webgpu';
import type { App } from '../core/app';
import { L } from '../core/i18n';
import { TSL, type N } from '../rendering/tsl';
import { WorkerClient } from '../workers/call';
import type { TraceMesh, TraceScene } from '../workers/tracer.worker';
import { GI_BOX, GI_RES } from '../rendering/lightField';
import { gather } from './gather';
import { ATLAS, CELL, CLEAN_WGSL, SUM_WGSL, TRACE_WGSL } from './shader';

/** One G-buffer channel; materials without lighting go out as light. */
class Channel extends THREE.Node {
  static get type() { return 'TraceChannel'; }
  constructor(private what: 'emission' | 'albedo' | 'normal') { super('vec4'); }
  setup(builder: any): any {
    const { vec4, output, diffuseColor, metalness, roughness, emissive, clearcoat, normalWorld, float } = TSL, m = builder.material, lit = !!m.isMeshStandardNodeMaterial && m.lights !== false;
    if (this.what === 'emission') return lit ? vec4(emissive, m.isMeshPhysicalNodeMaterial && m.useClearcoat ? clearcoat : float(0)) : vec4(output.rgb, -1);
    if (!lit) return vec4(0);
    return this.what === 'albedo' ? vec4(diffuseColor.rgb, metalness) : vec4(normalWorld, roughness);
  }
}
const LIMIT = 2_400_000, MAX_SAMPLES = 4096, STEPS = [1, 2, 4, 8];

export class PathTracer {
  active = false; samples = 0; triangles = 0; status: 'off' | 'gather' | 'build' | 'bake' | 'run' | 'done' = 'off';
  onChange: () => void = () => {};
  /** Pixels per CSS pixel of the traced picture. */
  scale = 1;
  private dev: GPUDevice; private worker = new WorkerClient<TraceMesh, TraceScene>(() => new Worker(new URL('../workers/tracer.worker.ts', import.meta.url), { type: 'module' }));
  private gbuf: THREE.RenderTarget | null = null; private atlas: THREE.RenderTarget | null = null; private layer: THREE.RenderTarget | null = null; private shown: THREE.RenderTarget | null = null;
  /** Filters the remaining noise; the strength follows the measured variance and goes to zero. */
  clean = true;
  private raw: GPUTexture | null = null; private mean: GPUTexture | null = null; private tmp: GPUTexture | null = null; private filter: GPUComputePipeline | null = null; private gf: GPUBindGroup[] = []; private steps: GPUBuffer[] = []; private own: GPUBuffer[] = []; private acc: GPUBuffer | null = null;
  private uni: GPUBuffer; private cnt: GPUBuffer; private lightBuf: GPUBuffer; private fieldBuf: GPUBuffer;
  private trace: GPUComputePipeline | null = null; private sum: GPUComputePipeline | null = null; private g0: GPUBindGroup | null = null; private g1: GPUBindGroup | null = null; private gs: GPUBindGroup | null = null;
  private mrt: N; private cam = new THREE.PerspectiveCamera(); private key = ''; private band = 0; private bands = 1; private spp = 1; private busy = false; private post: THREE.RenderPipeline | null = null; private ticket = 0;
  private lampIds = new Set<THREE.Material>(); private froze = false;

  constructor(private app: App) {
    this.dev = (app.renderer.backend as any).device;
    const buf = (size: number, usage: number) => this.dev.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    this.uni = buf(16 * 16, GPUBufferUsage.UNIFORM); this.cnt = buf(16, GPUBufferUsage.UNIFORM); this.steps = STEPS.map(() => buf(16, GPUBufferUsage.UNIFORM)); this.lightBuf = buf(512 * 64, GPUBufferUsage.STORAGE); this.fieldBuf = buf(GI_RES.x * GI_RES.y * GI_RES.z * 16, GPUBufferUsage.STORAGE);
    this.mrt = TSL.mrt({ emission: new Channel('emission'), albedo: new Channel('albedo'), normal: new Channel('normal') });
  }
  private gpu(t: THREE.Texture): GPUTexture { return (this.app.renderer.backend as any).get(t).texture; }
  private target(w: number, h: number, depth: boolean): THREE.RenderTarget {
    const rt = new THREE.RenderTarget(w, h, { count: 3, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, samples: 0 });
    ['emission', 'albedo', 'normal'].forEach((n, i) => { rt.textures[i].name = n; rt.textures[i].generateMipmaps = false; });
    if (depth) rt.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType);
    return rt;
  }
  async toggle(): Promise<void> { if (this.active || this.busy) this.stop(); else await this.start(); }

  async start(): Promise<void> {
    if (this.busy) return; this.busy = true; const my = ++this.ticket, app = this.app, live = () => my === this.ticket;
    this.froze = app.scheduler.freeze; app.scheduler.freeze = true;
    const step = async (s: PathTracer['status']) => { this.status = s; this.onChange(); await new Promise<void>((r) => setTimeout(r, 30)); };
    try {
      await step('gather');
      this.lampIds = new Set([app.lib.get('lampWarm'), app.lib.get('lampCool')]);
      const eye = new THREE.Vector3().setFromMatrixPosition(app.camera.matrixWorld);
      app.scene.updateMatrixWorld();
      const far = new THREE.Vector3(), skip = (o: THREE.Object3D) => o === app.land.group || (o !== app.scene && Math.abs(far.setFromMatrixPosition(o.matrixWorld).y - eye.y) > 60);
      const G = await gather(app.scene, skip, eye, LIMIT, () => new Promise((r) => setTimeout(r))); if (!live()) return;
      this.triangles = G.count;
      for (let i = 0; i < G.mesh.mat.length; i++) if (this.lampIds.has(G.materials[G.mesh.mat[i]])) G.mesh.mat[i] = (G.mesh.mat[i] | 0x80000000) >>> 0;
      await step('build');
      const { pos, nor, uv, mat } = G.mesh, S = await this.worker.run(G.mesh, [pos.buffer, nor.buffer, uv.buffer, mat.buffer] as ArrayBuffer[]); if (!live()) return;
      for (const b of this.own) b.destroy();
      this.own = [S.nodes, S.tris, S.attrs].map((a) => { const b = this.dev.createBuffer({ size: Math.max(64, a.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.dev.queue.writeBuffer(b, 0, a); return b; });
      await step('bake'); this.bakeMaterials(G.materials);
      if (!this.trace) {
        const make = (code: string) => this.dev.createComputePipelineAsync({ layout: 'auto', compute: { module: this.dev.createShaderModule({ code }), entryPoint: 'main' } });
        [this.trace, this.sum, this.filter] = await Promise.all([make(TRACE_WGSL), make(SUM_WGSL), make(CLEAN_WGSL)]); if (!live()) return;
      }
      this.g0 = this.dev.createBindGroup({ layout: this.trace.getBindGroupLayout(0), entries: [this.uni, ...this.own, this.lightBuf, this.fieldBuf].map((buffer, binding) => ({ binding, resource: { buffer } })) });
      this.writeField();
      app.floor.reflectStrength.value = 0; // the floor is really traced now
      this.resize();
      this.key = ''; this.active = true; this.status = 'run'; this.onChange();
    } catch (e) { console.error('Path tracing failed', e); this.app.hud.toast(L('Трассировка не запустилась на этой видеокарте', 'Path tracing did not start on this graphics card')); if (live()) { this.busy = false; this.stop(); } }
    finally { if (live()) this.busy = false; }
  }
  resize(): void { const r = this.app.renderer; r.setPixelRatio(Math.min(this.scale, 3840 / innerWidth)); r.setSize(innerWidth, innerHeight); }
  stop(): void {
    if (!this.active && !this.busy && this.status === 'off') return;
    this.ticket++; this.busy = false; this.active = false; this.status = 'off'; this.samples = 0; this.app.floor.reflectStrength.value = 1; this.app.scheduler.freeze = this.froze;
    this.app.camera.updateProjectionMatrix(); this.app.resize(); this.app.applyQuality(); this.free(); this.onChange();
  }
  private free(): void {
    for (const b of this.own) b.destroy(); this.own = []; this.acc?.destroy(); this.acc = null; this.raw?.destroy(); this.raw = null; this.mean?.destroy(); this.mean = null; this.tmp?.destroy(); this.tmp = null;
    for (const t of [this.gbuf, this.atlas, this.layer, this.shown]) { t?.depthTexture?.dispose(); t?.dispose(); } this.gbuf = this.atlas = this.layer = this.shown = null; this.post?.dispose(); this.post = null; this.g0 = this.g1 = this.gs = null;
  }

  /** Every material is drawn once on a small tile, so rays that bounce can look it up. */
  private bakeMaterials(list: THREE.Material[]): void {
    const r = this.app.renderer, n = ATLAS / CELL, sc = new THREE.Scene(), g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); const ix = Array.from(g.index!.array); g.setIndex([...ix, ...ix.slice().reverse()]);
    if (list.length > n * n) console.warn('Path tracing: too many materials');
    list.slice(0, n * n).forEach((m, i) => { const q = new THREE.Mesh(g, m); q.position.set((i % n) + 0.5, 0, Math.floor(i / n) + 0.5); q.frustumCulled = false; sc.add(q); });
    const h = n / 2, cam = new THREE.OrthographicCamera(-h, h, h, -h, 0.1, 20); cam.position.set(h, 10, h); cam.up.set(0, 0, -1); cam.lookAt(h, 0, h); cam.updateMatrixWorld();
    this.atlas?.dispose(); this.atlas = this.target(ATLAS, ATLAS, false);
    this.draw(this.atlas, sc, cam, this.mrt, true, true, false); g.dispose();
  }
  private draw(rt: THREE.RenderTarget, scene: THREE.Scene, cam: THREE.Camera, mrt: N | null, clear: boolean, opaque: boolean, transparent: boolean): void {
    const r = this.app.renderer as any, old = { t: r.getRenderTarget(), m: r.getMRT(), a: r.autoClear, o: r.opaque, p: r.transparent };
    r.setRenderTarget(rt); r.setMRT(mrt); r.autoClear = clear; r.opaque = opaque; r.transparent = transparent;
    try { r.render(scene, cam); } finally { r.setRenderTarget(old.t); r.setMRT(old.m); r.autoClear = old.a; r.opaque = old.o; r.transparent = old.p; }
  }
  private writeField(): void {
    const gi = this.app.gi, n = GI_RES, a = new Float32Array(n.x * n.y * n.z * 4), c = new THREE.Color(), p = new THREE.Vector3(), size = GI_BOX.max.clone().sub(GI_BOX.min); let o = 0;
    for (let z = 0; z < n.z; z++) for (let y = 0; y < n.y; y++) for (let x = 0; x < n.x; x++) { gi.sampleL0(p.set((x + 0.5) / n.x, (y + 0.5) / n.y, (z + 0.5) / n.z).multiply(size).add(GI_BOX.min), c); a[o++] = Math.max(0, c.r); a[o++] = Math.max(0, c.g); a[o++] = Math.max(0, c.b); a[o++] = 0; }
    this.dev.queue.writeBuffer(this.fieldBuf, 0, a);
  }
  private writeLights(eye: THREE.Vector3): number {
    const a = new Float32Array(512 * 16), p = new THREE.Vector3(), t = new THREE.Vector3(), house = new Set<THREE.Object3D>(this.app.rig.group.children), keys = new Set<THREE.Object3D>(this.app.rig.keySpots); let n = 0;
    const walk = (o: THREE.Object3D) => {
      if (!o.visible) return; const l = o as any;
      if ((l.isPointLight || l.isSpotLight) && l.intensity > 1e-4 && n < 512) {
        p.setFromMatrixPosition(l.matrixWorld);
        if (p.distanceTo(eye) < 70) {
          const k = n++ * 16, lamp = house.has(l) && !keys.has(l); a.set([p.x, p.y, p.z, l.distance, l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity, l.decay], k);
          if (l.isSpotLight) { t.setFromMatrixPosition(l.target.matrixWorld).sub(p).normalize(); a.set([t.x, t.y, t.z], k + 8); a[k + 12] = Math.cos(l.angle); a[k + 13] = Math.cos(l.angle * (1 - l.penumbra)); } else a[k + 12] = a[k + 13] = -2;
          a[k + 11] = lamp ? 2.6 : 1; a[k + 14] = lamp ? 0.09 : 0.05; a[k + 15] = lamp ? 0.5 : keys.has(l) ? 0.08 : 0.3; // a ray may stop short of its lamp, which sits in a housing
        }
      }
      for (const c of o.children) walk(c);
    };
    walk(this.app.scene); this.dev.queue.writeBuffer(this.lightBuf, 0, a, 0, Math.max(16, n * 16)); return n;
  }

  private setup(w: number, h: number): void {
    this.acc?.destroy(); this.raw?.destroy(); this.mean?.destroy(); this.tmp?.destroy(); for (const t of [this.gbuf, this.layer, this.shown]) { t?.depthTexture?.dispose(); t?.dispose(); } this.post?.dispose();
    const r = this.app.renderer as any; this.gbuf = this.target(w, h, true);
    const plain = () => { const t = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, samples: 0 }); t.texture.generateMipmaps = false; return t; };
    this.layer = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, samples: 0 }); this.layer.depthTexture = this.gbuf.depthTexture; this.shown = plain();
    for (const t of [this.gbuf, this.layer, this.shown]) r.initRenderTarget(t);
    const tex = () => this.dev.createTexture({ size: [w, h], format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING }); this.raw = tex(); this.mean = tex(); this.tmp = tex();
    this.acc = this.dev.createBuffer({ size: w * h * 16, usage: GPUBufferUsage.STORAGE });
    const [e, al, no] = this.gbuf.textures.map((t) => this.gpu(t).createView()), [me, ma, mn] = this.atlas!.textures.map((t) => this.gpu(t).createView());
    this.g1 = this.dev.createBindGroup({ layout: this.trace!.getBindGroupLayout(1), entries: [al, no, e, this.gpu(this.gbuf.depthTexture!).createView(), ma, mn, me, this.raw.createView()].map((resource, binding) => ({ binding, resource })) });
    this.gs = this.dev.createBindGroup({ layout: this.sum!.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.cnt } }, { binding: 1, resource: { buffer: this.acc } }, { binding: 2, resource: this.gpu(this.layer.texture).createView() }, { binding: 3, resource: this.mean.createView() }] });
    const mv = this.mean.createView(), tv = this.tmp.createView();
    this.gf = STEPS.map((_, i) => this.dev.createBindGroup({ layout: this.filter!.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.steps[i] } }, { binding: 1, resource: i % 2 ? tv : mv }, { binding: 2, resource: no }, { binding: 3, resource: al }, { binding: 4, resource: e }, { binding: 5, resource: i % 2 ? mv : tv }] }));
    this.post = this.app.pipe.developed(this.shown.texture);
  }
  private size = { w: 0, h: 0 };
  private copy(from: GPUTexture, to: GPUTexture): void { const e = this.dev.createCommandEncoder(); e.copyTextureToTexture({ texture: from }, { texture: to }, [this.size.w, this.size.h]); this.dev.queue.submit([e.finish()]); }

  render(): void {
    const app = this.app, r = app.renderer, C = app.camera, v = r.getDrawingBufferSize(new THREE.Vector2()), w = v.x, h = v.y, lens = app.photo.aperture * 0.0045, focus = Math.max(0.15, app.photo.focus);
    if (w !== this.size.w || h !== this.size.h || !this.gbuf) { this.size = { w, h }; this.setup(w, h); this.key = ''; }
    const key = [...C.matrixWorld.elements, ...C.projectionMatrix.elements, lens, lens ? focus : 0].map((x) => x.toFixed(5)).join();
    if (key !== this.key) { this.key = key; this.samples = 0; this.band = 0; app.portals.render(C, () => false); }
    if (this.samples >= MAX_SAMPLES) { if (this.status !== 'done') { this.status = 'done'; this.onChange(); } this.post!.render(); return; }
    this.status = 'run';
    if (this.band === 0) {
      // Shifted lens point and sub-pixel offset, with the plane of focus held still.
      const s = this.samples, rad = (b: number, i: number) => { let f = 1, x = 0; while (i > 0) { f /= b; x += f * (i % b); i = Math.floor(i / b); } return x; }, jx = rad(2, s + 1) - 0.5, jy = rad(3, s + 1) - 0.5, a = rad(5, s + 1) * Math.PI * 2, q = Math.sqrt(rad(7, s + 1)) * lens, dx = Math.cos(a) * q, dy = Math.sin(a) * q, c = this.cam;
      c.copy(C, false); c.coordinateSystem = C.coordinateSystem; c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; c.layers.mask = C.layers.mask;
      c.matrixWorld.copy(C.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(dx, dy, 0)); c.matrixWorldInverse.copy(c.matrixWorld).invert();
      const P = c.projectionMatrix.copy(C.projectionMatrix).elements; P[8] += -(P[0] * dx) / focus + (2 * jx) / w; P[9] += -(P[5] * dy) / focus + (2 * jy) / h; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      this.draw(this.gbuf!, app.scene, c, this.mrt, true, true, false);
      const eye = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), n = this.writeLights(eye), f = new Float32Array(64), iu = new Uint32Array(f.buffer), L0 = app.land.u, sun = app.rig.sun, size = GI_BOX.max.clone().sub(GI_BOX.min);
      f.set(new THREE.Matrix4().multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse).elements, 0); f.set([eye.x, eye.y, eye.z, s], 16); iu.set([w, h, 0, 5], 20);
      const sd = L0.sunDir.value as THREE.Vector3; f.set([sd.x, sd.y, sd.z, Math.cos(0.0075)], 24); f.set([sun.color.r * sun.intensity, sun.color.g * sun.intensity, sun.color.b * sun.intensity, 2.1], 28);
      const z = L0.zenith.value, o = L0.horizon.value, g = L0.sunColor.value; f.set([z.r, z.g, z.b, L0.skyI.value], 32); f.set([o.r, o.g, o.b, L0.night.value], 36); f.set([g.r, g.g, g.b, L0.sunI.value], 40);
      f.set([4.2, 0, 14 / Math.max(0.3, app.pipe.exposure.value as number), n], 44); f.set([GI_BOX.min.x, GI_BOX.min.y, GI_BOX.min.z, this.spp], 48); f.set([GI_RES.x, GI_RES.y, GI_RES.z, 0], 52); f.set([size.x, size.y, size.z, 0], 56);
      this.dev.queue.writeBuffer(this.uni, 0, f);
    }
    const rows = Math.ceil(h / this.bands / 8) * 8, from = this.band * rows; this.dev.queue.writeBuffer(this.uni, 88, new Uint32Array([from]));
    const e = this.dev.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(this.trace!); p.setBindGroup(0, this.g0!); p.setBindGroup(1, this.g1!); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(Math.max(1, Math.min(rows, h - from)) / 8)); p.end(); this.dev.queue.submit([e.finish()]);
    this.band++;
    if (from + rows >= h) {
      this.copy(this.raw!, this.gpu(this.layer!.texture));
      this.draw(this.layer!, app.scene, this.cam, null, false, false, true);
      this.dev.queue.writeBuffer(this.cnt, 0, new Uint32Array([w, h, this.samples, 0]));
      const e2 = this.dev.createCommandEncoder(), q = e2.beginComputePass(); q.setPipeline(this.sum!); q.setBindGroup(0, this.gs!); q.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      if (this.clean) { STEPS.forEach((st, i) => this.dev.queue.writeBuffer(this.steps[i], 0, new Uint32Array([w, h, st, lens > 0 ? 0 : 1]))); q.setPipeline(this.filter!); for (const b of this.gf) { q.setBindGroup(0, b); q.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); } }
      q.end(); this.dev.queue.submit([e2.finish()]);
      this.copy(this.mean!, this.gpu(this.shown!.texture)); this.samples++; this.band = 0; this.pace(); if (this.samples % 4 === 1) this.onChange();
    }
    this.post!.render();
  }
  private t0 = 0; private waiting = false;
  /** Splits a sample into bands on slow cards, so that the page stays responsive, and adds paths on fast ones. */
  private pace(): void {
    if (this.waiting) return; this.waiting = true; this.t0 = performance.now();
    void this.dev.queue.onSubmittedWorkDone().then(() => { const ms = performance.now() - this.t0; this.waiting = false; if (ms > 90) { if (this.spp > 1) this.spp--; else if (this.bands < 24) this.bands = Math.min(24, this.bands * 2); this.band = 0; } else if (ms < 26) { if (this.bands > 1) { this.bands = this.bands >> 1; this.band = 0; } else if (this.spp < 4) this.spp++; } });
  }
  dispose(): void { this.stop(); this.worker.dispose(); for (const b of [this.uni, this.cnt, ...this.steps, this.lightBuf, this.fieldBuf]) b.destroy(); }
}
