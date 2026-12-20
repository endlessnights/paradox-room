/**
 * Draw submission for a museum in which almost nothing moves.
 *
 * three.js refreshes every object that has a node material in every pass of every frame: it walks
 * the nodes, compares some forty pipeline states and rebuilds the bind groups. Profiling showed
 * that this, not the shaders, filled the frame (about 1200 draws, 15-30 ms of CPU). This module adds:
 *
 *  - the short way: an object whose inputs did not change since its last draw in the same pass is
 *    submitted with the buffers it already has. Inputs are its material, geometry, matrix, the
 *    "stamp" of the exhibit it belongs to and a global epoch;
 *  - pipelines that are created by worker threads, the object is left out until its pipeline is
 *    ready; and a ceiling on the time one frame may spend on building shaders;
 *  - culling of whole exhibits and halls against the frustum of each pass.
 *
 * It replaces internals of one exact three.js revision. With another revision, or with `?slowpath`
 * in the address, everything goes through the stock code.
 */
import * as THREE from 'three/webgpu';
import { TSL } from './tsl';

const SUPPORTED = '187';

/** Whoever changes the look of a group of objects. `drawStamp` grows with every change. */
export interface Owner { drawStamp: number }
interface Slot {
  ctx: unknown; pass: unknown; mat: THREE.Material; src: THREE.Material | null; lights: any; ro: any; state: any;
  epoch: number; matV: number; srcV: number; geo: THREE.BufferGeometry; geoV: number; attrs: any[]; stamp: number; key: number; recv: boolean; m: Float64Array; count: number;
}
export interface PassCost { name: string; ms: number; draws: number; fast: number; tris: number; runs: number }

/** Uniforms shared by many materials and changed by the building itself belong to the render group: one upload per pass instead of one per object. */
export const shared = <T>(u: T): T => ((u as any).setGroup((TSL as any).renderGroup), u);

/** What a pass changes in the renderer and puts back at its end, unless it fails. */
const KEEP = ['_currentRenderContext', '_currentRenderObjectFunction', '_handleObjectFunction', '_currentRenderBundle', '_currentSourceMaterial', '_callDepth', '_renderTarget', '_activeCubeFace', '_activeMipmapLevel', '_mrt', '_renderObjectFunction', '_outputRenderTarget'];

const OWNER = Symbol('owner'), SLOTS = Symbol('slots'), STEADY = Symbol('steady'), BOUND = Symbol('bound'), VIEW = Symbol('view'), ZONE = Symbol('zone');
/** Marks a uniform whose `onObjectUpdate` depends on the camera. */
export const perView = <T>(u: T): T => ((u as any)[VIEW] = true, u);
/** This material looks the same until the epoch changes: the materials of the building and of solid parts. */
export function steady<M extends THREE.Material>(m: M): M { (m as any)[STEADY] = true; return m; }
export const isSteady = (m: THREE.Material): boolean => (m as any)[STEADY] === true;
/** Everything below `root` is redrawn the long way only after `owner.drawStamp` has changed. */
export function own(root: THREE.Object3D, owner: Owner): void { (root as any)[OWNER] = owner; }
/** World sphere around everything below `o`; passes that do not see it skip the whole branch. null switches it off. */
export function bound(o: THREE.Object3D, s: THREE.Sphere | null): void { (o as any)[BOUND] = s; }

/** Which halls the branch can be seen from; a pass whose eye reaches none of them leaves it out. */
export function inZones(o: THREE.Object3D, cells: readonly string[] | null): void { (o as any)[ZONE] = cells; }
/** Line of sight through the doorways, for the camera of a pass. */
export interface Sight { open: boolean; reaches(cell: string, c: THREE.Vector3, r: number): boolean }

/** Sphere around everything `root` can show, hidden parts and the reach of its lights included. */
export function reachOf(root: THREE.Object3D, center: THREE.Vector3, least: number): THREE.Sphere {
  let r = least; const s = new THREE.Sphere(), v = new THREE.Vector3();
  root.traverse((o: any) => {
    if (o.isPointLight || o.isSpotLight) { r = Math.max(r, v.setFromMatrixPosition(o.matrixWorld).distanceTo(center) + (o.distance || 12)); return; }
    if (!o.geometry || o.frustumCulled === false) return;
    if (o.isInstancedMesh) { if (!o.count) return; o.computeBoundingSphere(); s.copy(o.boundingSphere); } else { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); s.copy(o.geometry.boundingSphere); }
    if (!(s.radius >= 0 && s.radius < 1e4)) return; s.applyMatrix4(o.matrixWorld); r = Math.max(r, s.center.distanceTo(center) + s.radius);
  });
  return new THREE.Sphere(center.clone(), r + 0.3);
}

function ownerOf(o: any): Owner | null {
  let v = o[OWNER]; if (v !== undefined) return v;
  for (let p = o.parent; p; p = p.parent) if (p[OWNER]) { v = p[OWNER]; break; }
  return (o[OWNER] = v ?? null);
}

export class FastPath {
  on = false;
  /** Grows when something changes that every material reads: probes, resolution, quality, the label atlas. */
  epoch = 1;
  /** Milliseconds one frame may spend on building shaders for things seen for the first time. */
  buildBudget = Infinity;
  /** Pipelines are made by worker threads and the object waits. Off for stills, where nothing may be missing. */
  async = false;
  /** While set, projections ignore the frustum: preparation of everything, not only of what is in view now. */
  everything = false;
  readonly stats = { draws: 0, fast: 0, slow: 0, built: 0, deferred: 0, waiting: 0, skippedGroups: 0, buildMs: 0 };
  /** Counters since the start of the page. */
  readonly total = { built: 0, deferred: 0, async: 0, sync: 0 };
  readonly passes = new Map<string, PassCost>();
  /** Passes in which something was left out because its shader was not ready. Pictures that stay for long (sun shadow, probes) are taken again. */
  readonly missed = new Set<string>();
  private spent = 0; private late = 0;
  /** Changes whenever a pass begins or ends. */
  private token = 1;
  private stack: { name: string; t: number; inner: number }[] = [];
  private keyCall = -1; private keyLights: unknown = null; private keyValue = 0;
  private sink: Promise<unknown>[] = [];
  private names = new WeakMap<THREE.Camera, string>(); private sights = new WeakMap<THREE.Camera, Sight>();

  constructor(readonly renderer: THREE.WebGPURenderer, readonly scene: THREE.Scene) {
    this.watch();
    if (THREE.REVISION !== SUPPORTED || new URLSearchParams(globalThis.location?.search ?? '').has('slowpath')) return;
    this.on = true; this.patchDraw(); this.patchProject();
  }
  /** Name of the pass in the statistics. */
  name(c: THREE.Camera, s: string): void { this.names.set(c, s); }
  /** Lets the passes of this camera leave out halls its eye cannot reach. */
  look(c: THREE.Camera, v: Sight): void { this.sights.set(c, v); }
  begin(): void { const s = this.stats; s.draws = s.fast = s.slow = s.built = s.deferred = s.waiting = s.skippedGroups = s.buildMs = 0; this.spent = 0; if (this.on) (this.renderer as any)._callDepth = -1; for (const p of this.passes.values()) p.ms = p.draws = p.fast = p.tris = p.runs = 0; }
  /** Pipelines finished since the last call. */
  arrived(): number { const n = this.late; this.late = 0; return n; }
  bump(): void { this.epoch++; }

  // ------------------------------------------------------------- time per pass
  private watch(): void {
    const r = this.renderer as any, render = r.render, self = this;
    r.render = function (scene: THREE.Object3D, camera: THREE.Camera) {
      const name = scene !== self.scene ? 'post' : self.names.get(camera) ?? ((camera as any).isOrthographicCamera ? 'sun shadow' : r.getRenderObjectFunction() ? 'spot shadow' : camera.parent && (camera.parent as any).isCubeCamera ? 'probe' : 'other');
      // a reflection sees other lamps than the view around it; the view gets its own list back
      const node = self.stack.length ? r.lighting.getNode(self.scene) : null, lamps = node ? [...node.getLights()] : null;
      const e = { name, t: performance.now(), inner: 0 }; self.stack.push(e); self.token++;
      let p = self.passes.get(name); if (!p) self.passes.set(name, (p = { name, ms: 0, draws: 0, fast: 0, tris: 0, runs: 0 })); p.runs++;
      const was = KEEP.map((k) => r[k]), frame = r._nodes?.nodeFrame, id = frame?.renderId, list = r.lighting._cache?.length, nest = r.lighting._activeRenders?.get(scene);
      try { return render.call(this, scene, camera); } catch (err) {
        // three.js leaves its state half changed: without this a single error switches off tone mapping and reflections for good
        KEEP.forEach((k, i) => { r[k] = was[i]; }); if (frame) frame.renderId = id; if (list !== undefined) r.lighting._cache.length = list; if (nest !== undefined) r.lighting._activeRenders.set(scene, nest); else r.lighting._activeRenders?.delete(scene); self.failed(name, err);
      } finally { if (lamps) node.setLights(lamps); self.stack.pop(); self.token++; const d = performance.now() - e.t; p.ms += d - e.inner; const up = self.stack[self.stack.length - 1]; if (up) up.inner += d; }
    };
  }

  /** Errors inside passes, by text: each is reported once, counted always. */
  readonly errors = new Map<string, number>();
  private failed(pass: string, err: unknown): void {
    const k = `${pass}: ${err instanceof Error ? err.message : String(err)}`, n = this.errors.get(k) ?? 0; if (n || this.errors.size < 50) this.errors.set(k, n + 1);
    if (!n) console.error(`[render] ${pass} was cut short`, err);
  }

  // ---------------------------------------------------------------- submission
  private sceneKey(nodes: any, lights: any, calls: number): number {
    if (this.keyCall !== calls || this.keyLights !== lights) { this.keyCall = calls; this.keyLights = lights; this.keyValue = nodes.getCacheKey(this.scene, lights); }
    return this.keyValue;
  }
  private patchDraw(): void {
    const r = this.renderer as any, self = this, stock = r._renderObjectDirect, st = this.stats, museum = this.scene;
    const direct = function (this: any, object: any, material: any, scene: any, camera: any, lights: any, group: any, clip: any, pass: any): void {
      if (!self.on || scene !== museum || this._currentRenderBundle !== null) { stock.call(this, object, material, scene, camera, lights, group, clip, pass); return; }
      const nodes = this._nodes, ctx = this._currentRenderContext, src = this._currentSourceMaterial as THREE.Material | null, look = src ?? material, cost = self.passes.get(self.stack[self.stack.length - 1]?.name ?? '');
      st.draws++; if (cost) cost.draws++;
      const shadow = material.isShadowPassMaterial === true;
      let slots: Slot[] | undefined = object[SLOTS], slot: Slot | null = null;
      if (slots) for (let i = 0; i < slots.length; i++) { const s = slots[i]; if (s.ctx === ctx && s.mat === material && s.src === src && s.lights === lights && s.pass === pass) { slot = s; break; } }
      const key = shadow ? 0 : self.sceneKey(nodes, lights, this.info.calls);
      if (slot && group === null && self.fresh(slot, object, look, material, src, key)) {
        const ro = slot.ro; ro.camera = camera; ro.drawRange = object.geometry.drawRange; ro.group = null;
        self.shareOnce(this, slot.state, ro);
        this.backend.draw(ro, this.info);
        st.fast++; if (cost) cost.fast++;
        return;
      }
      st.slow++;
      const ro = this._objects.get(object, material, scene, camera, lights, ctx, clip, pass);
      ro.drawRange = object.geometry.drawRange; ro.group = group;
      const fresh = ro._nodeBuilderState === null;
      if (fresh) {
        if (self.spent > self.buildBudget) { st.deferred++; self.total.deferred++; self.missed.add(cost?.name ?? ''); return; }
        const t = performance.now(); ro.getNodeBuilderState(); self.full(this, ro);
        this._pipelines.getForRender(ro, self.async ? self.sink : null); self.collect();
        const d = performance.now() - t; self.spent += d; st.buildMs += d; st.built++; self.total.built++;
      } else { self.full(this, ro); this._pipelines.getForRender(ro, self.async ? self.sink : null); self.collect(); }
      if (!this._pipelines.isReady(ro)) { st.waiting++; self.missed.add(cost?.name ?? ''); return; }
      this.backend.draw(ro, this.info); nodes.updateAfter(ro);
      if (group !== null || clip?.unionClippingCount) return;
      // remember what it was drawn with
      const owner = isSteady(look) ? null : ownerOf(object); if (!isSteady(look) && !owner) return;
      const state = ro.getNodeBuilderState(); if (state.__live === undefined) state.__live = self.live(state); if (state.__live) return;
      if (object.isSkinnedMesh || object.morphTargetInfluences) return;
      const attrs = ro.getAttributes();
      if (!slot) { slot = { m: new Float64Array(16) } as Slot; if (!slots) object[SLOTS] = slots = []; if (slots!.length > 24) slots!.shift(); slots!.push(slot); }
      slot.ctx = ctx; slot.pass = pass; slot.mat = material; slot.src = src; slot.lights = lights; slot.ro = ro; slot.state = state; slot.epoch = self.epoch; slot.matV = material.version; slot.srcV = look.version;
      slot.geo = object.geometry; slot.attrs = attrs; slot.geoV = self.version(object, attrs); slot.stamp = owner ? owner.drawStamp : 0; slot.key = key; slot.recv = object.receiveShadow; slot.count = object.count ?? 0; slot.m.set(object.matrixWorld.elements);
    };
    // An object that was put off and then thrown away never took its share of the common buffers. The stock code
    // would still give that share back, and the buffers of everybody else would be destroyed with it.
    const B = r._bindings, drop = B.deleteForRender; B.deleteForRender = function (ro: any): void { if (this.get(ro).initialized === true) drop.call(this, ro); else this.delete(ro); };
    r._renderObjectDirect = direct; if (r._handleObjectFunction === stock) r._handleObjectFunction = direct;
  }
  private collect(): void {
    const n = this.sink.length; if (!n) return;
    this.total.async += n; for (const p of this.sink.splice(0)) p.then(() => { this.late++; }, () => {});
  }
  private full(r: any, ro: any): void {
    r._nodes.updateBefore(ro); r._geometries.updateForRender(ro); r._nodes.updateForRender(ro); r._bindings.updateForRender(ro);
    ro.getNodeBuilderState().__rid = this.token;
  }
  /**
   * What all objects of a pass share (camera, lights, shadow maps, day) is refreshed by the first of them.
   * A nested pass (shadows, the reflection in the floor) writes to the same buffers, so afterwards everybody asks again.
   */
  private shareOnce(r: any, state: any, ro: any): void {
    if (state.__rid === this.token) return; state.__rid = this.token;
    r._nodes.updateBefore(ro); state.__rid = this.token; r._nodes.updateForRender(ro); r._bindings.updateSharedForRender(ro);
    const t = ro.lightsNode._lightsTexture; if (t) r._textures.updateTexture(t);
  }
  private fresh(s: Slot, o: any, look: THREE.Material, mat: THREE.Material, src: THREE.Material | null, key: number): boolean {
    if (s.epoch !== this.epoch || s.key !== key || s.geo !== o.geometry || s.matV !== mat.version || (src !== null && s.srcV !== src.version) || s.recv !== o.receiveShadow) return false;
    if (!isSteady(look) && s.stamp !== (o[OWNER] as Owner | null)?.drawStamp) return false;
    const a = s.m, b = o.matrixWorld.elements;
    if (a[12] !== b[12] || a[13] !== b[13] || a[14] !== b[14] || a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2] || a[4] !== b[4] || a[5] !== b[5] || a[6] !== b[6] || a[8] !== b[8] || a[9] !== b[9] || a[10] !== b[10]) return false;
    return s.geoV === this.version(o, s.attrs) && s.count === (o.count ?? 0);
  }
  private version(o: any, attrs: any[]): number {
    let v = 0; for (let i = 0; i < attrs.length; i++) { const a = attrs[i]; v += a.isInterleavedBufferAttribute ? a.data.version : a.version; }
    const g = o.geometry; if (g.index) v += g.index.version + g.index.id * 7919;
    if (o.isInstancedMesh) { v += o.instanceMatrix.version; if (o.instanceColor) v += o.instanceColor.version; }
    return v;
  }
  /** Materials that read the position of the camera through an object uniform must be refreshed for every view. */
  private live(state: any): boolean {
    for (const n of state.updateNodes) if (n[VIEW] || n.scope === 'viewPosition') return true;
    for (const n of state.updateBeforeNodes) if ((n.getUpdateBeforeType?.() ?? n.updateBeforeType) === 'object') return true;
    for (const n of state.updateAfterNodes) if ((n.getUpdateAfterType?.() ?? n.updateAfterType) === 'object') return true;
    return false;
  }

  // ------------------------------------------------------------------- culling
  private patchProject(): void {
    const p = (this.renderer as any).drawingPipeline, self = this, project = p.project, culled = p.isCulled;
    p.project = function (object: any, camera: any, order: number, list: any, clip: any): void {
      if (object.visible === false) return;
      const b: THREE.Sphere | null | undefined = object[BOUND];
      if (b && !self.everything && !camera.isArrayCamera) {
        if (!this._frustum.intersectsSphere(b)) { self.stats.skippedGroups++; return; }
        const z: readonly string[] | null | undefined = object[ZONE], v = z && self.sights.get(camera);
        if (v && !v.open) { let seen = false; for (let i = 0; i < z.length && !seen; i++) seen = v.reaches(z[i], b.center, b.radius); if (!seen) { self.stats.skippedGroups++; return; } }
      }
      project.call(this, object, camera, order, list, clip);
    };
    p.isCulled = function (object: any, camera: any): boolean { return self.everything ? false : culled.call(this, object, camera); };
  }
}
