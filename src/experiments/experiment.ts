/** Base class and lifecycle shared by every exhibit. */
import * as THREE from 'three/webgpu';
import { own } from '../rendering/fastpath';
import { ModelKit } from '../geometry/kit';
import { ParamStore } from '../core/params';
import type { ExperimentDef, FrameInfo, L10n, ParamValue } from '../core/types';
import type { MaterialLibrary } from '../materials/library';
import type { LabelAtlas } from '../geometry/labels';
import type { Physics, Prop } from '../physics/physics';
import { rayPlane, type Interactable, type Interaction } from '../interaction/interaction';
import type { Console, ConsoleSystem, ConsoleTarget } from '../interaction/consoles';
import type { Player } from '../physics/player';
import type { QualityProfile } from '../settings/settings';
import type { AudioEngine, Voice } from '../audio/audio';
import type { PortalSystem } from '../rendering/portals';
import { contactShadows, isContactMaterial } from '../visual/contact';

/** Services an exhibit may use. */
export interface ExperimentContext {
  renderer: THREE.WebGPURenderer;
  backend: 'webgpu' | 'webgl2';
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  lib: MaterialLibrary;
  atlas: LabelAtlas;
  physics: Physics;
  interaction: Interaction;
  consoles: ConsoleSystem;
  player: Player;
  audio: AudioEngine;
  portals: PortalSystem;
  quality: QualityProfile;
  /** The whole building, for the model in the south hall. */
  museum: { readonly exhibits: readonly { def: ExperimentDef; at: [number, number, number]; rot: number; state: string }[]; go(id: string): void; goHall(id: string): void };
}

/** A camera the visitor can look through, e.g. the Moebius tram. */
export interface InsideView { label: L10n; fov?: number; update(camera: THREE.PerspectiveCamera, dt: number): void }

export interface SavedExperiment { p?: Record<string, ParamValue>; paused?: boolean; speed?: number; s?: unknown }

export abstract class Experiment implements ConsoleTarget {
  /** Everything visible; placed in the hall by the layout. +Z faces the visitor, floor at y = 0. */
  readonly root = new THREE.Group();
  readonly params: ParamStore;
  /**
   * Told about every change of the controls a visitor can see: a parameter (key null), pause or speed (null), or an action such as
   * '$reset', '$step' or an action parameter. Group sessions listen here to pass the leader's demonstration on; nobody else does.
   */
  static control: ((x: Experiment, action: string | null) => void) | null = null;
  private _paused = false; private _speed = 1;
  get paused(): boolean { return this._paused; }
  set paused(v: boolean) { if (v === this._paused) return; this._paused = v; Experiment.control?.(this, null); }
  get speed(): number { return this._speed; }
  set speed(v: number) { if (v === this._speed) return; this._speed = v; Experiment.control?.(this, null); }
  /** Simulated seconds since the last reset. */
  time = 0;
  ready = false;
  /** Grows with every change of the picture; the renderer redraws untouched exhibits from ready-made buffers. */
  drawStamp = 0;
  /** World-space boxes of rooms that belong to the exhibit but lie elsewhere and are reached through portals. */
  readonly annex: THREE.Box3[] = [];
  /** Set when the exhibit offers a camera inside the installation. */
  insideView: InsideView | null = null;
  protected ctx!: ExperimentContext;
  console: Console | null = null;
  voice: Voice | null = null;
  private floorPrints: { x: number; z: number; w: number; d: number; r: number; round: boolean }[] = [];
  private stepPending = 0;
  private cleanup: (() => void)[] = [];

  constructor(readonly def: ExperimentDef) {
    this.params = new ParamStore(def.params);
    this.root.name = `exp:${def.id}`; own(this.root, this);
  }
  get id(): string { return this.def.id; }

  // ---- for subclasses ---------------------------------------------------
  /** Build the visual representation. Use `this.kit()` for solid parts and `this.add()` for live meshes. */
  protected abstract build(): void | Promise<void>;
  /** Advance the simulation. `dt` is simulated time (already scaled, never above 0.1). */
  protected tick(_dt: number, _info: FrameInfo): void {}
  /** Per visible frame, also while paused: camera-dependent or cosmetic updates. */
  protected frame(_dt: number, _info: FrameInfo): void {}
  protected onParam(_key: string, _value: ParamValue): void {}
  protected onAction(_key: string): void {}
  protected onReset(): void {}
  protected onQuality(_q: QualityProfile): void {}
  /** JSON-serialisable simulation state worth restoring (parameters are saved automatically). */
  protected getState(): unknown { return undefined; }
  protected setState(_s: any): void {}
  protected onDispose(): void {}

  /** A new modelling kit. Call `this.addKit(kit)` when done. */
  protected kit(): ModelKit { return new ModelKit(this.ctx.lib, this.ctx.atlas); }
  /** Merges a kit into the exhibit and registers its colliders. */
  protected addKit(k: ModelKit, name = this.id, parent: THREE.Object3D = this.root): THREE.Group {
    const g = k.build(name);
    parent.add(g);
    for (const c of k.colliders) {
      const h = c.kind === 'box' ? c.size[1] / 2 : c.size[1] / 2;
      if (parent === this.root && Math.abs(c.center[1] - h) < 0.12) this.floorPrints.push({ x: c.center[0], z: c.center[2], w: c.kind === 'box' ? c.size[0] : c.size[0] * 2, d: c.kind === 'box' ? c.size[2] : c.size[0] * 2, r: 2 * Math.atan2(c.quat[1], c.quat[3]), round: c.kind === 'cylinder' });
    }
    if (k.colliders.length) { this.root.updateWorldMatrix(true, true); this.defer(this.ctx.physics.addStatic(k.colliders, parent.matrixWorld)); }
    return g;
  }
  protected add<T extends THREE.Object3D>(o: T, parent: THREE.Object3D = this.root): T { parent.add(o); return o; }
  protected touch(i: Interactable): Interactable { this.defer(this.ctx.interaction.add(i)); return i; }
  /** Registers a loose object. `mesh` is moved to the scene root at its current world pose. */
  protected prop(mesh: THREE.Object3D, shape: Parameters<Physics['addProp']>[2], radius = 0.1, density = 600): Prop {
    this.root.updateWorldMatrix(true, true); this.ctx.scene.attach(mesh);
    const p = this.ctx.physics.addProp(`${this.id}/${this.ctx.physics.props.length}`, mesh, shape, density);
    this.defer(this.ctx.interaction.addProp(p, radius)); this.props.push(p);
    this.defer(() => { mesh.removeFromParent(); this.ctx.physics.world.removeRigidBody(p.body); this.ctx.physics.props.splice(this.ctx.physics.props.indexOf(p), 1); });
    return p;
  }
  protected props: Prop[] = [];
  owns(p: Prop): boolean { return this.props.includes(p); }
  /** Coloured light thrown on the surroundings. No shadows; keep `range` small. */
  protected glow(color: number, intensity: number, range: number, at: [number, number, number]): THREE.PointLight {
    const l = new THREE.PointLight(color, intensity, range, 2); l.position.set(...at); l.layers.set(1); this.root.add(l); return l;
  }
  /**
   * Makes `object` draggable in a plane of the exhibit: 'xz' (a table top), 'xy' (a wall or board) or along one axis.
   * `move` receives the wanted position in the coordinates of the object's parent; it must apply it itself (and may clamp it).
   */
  protected handle(object: THREE.Object3D, plane: 'xz' | 'xy' | 'zy' | 'x' | 'y' | 'z', radius: number, hint: L10n, move: (p: THREE.Vector3, fine: boolean) => void, o: { onRelease?: () => void; onWheel?: (steps: number, fine: boolean) => void; onPress?: () => void; reach?: number } = {}): Interactable {
    const grab = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3(), hit = new THREE.Vector3();
    const normal = (ray: THREE.Ray) => {
      const q = object.parent!.getWorldQuaternion(new THREE.Quaternion());
      if (plane === 'xz') return n.set(0, 1, 0).applyQuaternion(q);
      if (plane === 'xy') return n.set(0, 0, 1).applyQuaternion(q);
      if (plane === 'zy') return n.set(1, 0, 0).applyQuaternion(q);
      const a = new THREE.Vector3(plane === 'x' ? 1 : 0, plane === 'y' ? 1 : 0, plane === 'z' ? 1 : 0).applyQuaternion(q); // the plane through the axis that faces the visitor best
      return n.copy(ray.direction).addScaledVector(a, -ray.direction.dot(a)).normalize();
    };
    const at = (ray: THREE.Ray) => { object.getWorldPosition(w); const h = rayPlane(ray, w, normal(ray), hit); return h && h.distanceTo(ray.origin) < 9 ? object.parent!.worldToLocal(h) : null; };
    return this.touch({ object, radius, cursor: 'grab', hint, reach: o.reach ?? 3.2, onWheel: o.onWheel,
      onPress: (i) => { const p = at(i.ray); grab.copy(object.position); if (p) grab.sub(p); else grab.set(0, 0, 0); o.onPress?.(); },
      onDrag: (i) => { const p = at(i.ray); if (!p) return; p.add(grab); if (plane.length === 1) { const k = plane as 'x' | 'y' | 'z', v = p[k]; p.copy(object.position); p[k] = v; } else if (plane === 'xz') p.y = object.position.y; else if (plane === 'xy') p.z = object.position.z; else p.x = object.position.x; move(p, i.fine); },
      onRelease: o.onRelease });
  }
  /** Makes `object` turn when dragged sideways or with the wheel; `turn` receives radians. */
  protected turnable(object: THREE.Object3D, radius: number, hint: L10n, turn: (radians: number) => void, o: { reach?: number; step?: number; onRelease?: () => void } = {}): Interactable {
    return this.touch({ object, radius, cursor: 'turn', hint, reach: o.reach ?? 3, onDrag: (i) => turn((i.dx - i.dy) * (i.fine ? 0.0015 : 0.009)), onWheel: (s, fine) => turn(s * (o.step ?? 0.09) * (fine ? 0.2 : 1)), onRelease: o.onRelease });
  }
  /** Soft dark pool where something stands on the floor; done automatically for kit colliders. */
  protected contact(x: number, z: number, w: number, d: number, round = false, r = 0): void { this.floorPrints.push({ x, z, w, d, r, round }); }
  protected defer(fn: () => void): void { this.cleanup.push(fn); }
  protected get num(): (k: string) => number { return (k) => this.params.num(k); }

  // ---- lifecycle, driven by the host --------------------------------------
  async init(ctx: ExperimentContext): Promise<void> {
    this.ctx = ctx;
    this.root.updateMatrixWorld(true);
    await this.build();
    if (this.def.console !== false) {
      const c = this.def.console ?? { x: this.def.size.w / 2 + 0.2, z: this.def.size.d / 2 + 0.35, rot: 0 };
      this.console = ctx.consoles.add(this, this.root, c);
      this.defer(ctx.physics.addStatic([{ kind: 'box', center: [c.x, 0.5, c.z], size: [0.75, 1.0, 0.36], quat: [0, Math.sin((c.rot ?? 0) / 2), 0, Math.cos((c.rot ?? 0) / 2)] }], this.root.matrixWorld));
    }
    if (this.console) { const c = this.def.console || { x: this.def.size.w / 2 + 0.2, z: this.def.size.d / 2 + 0.35, rot: 0 }; if (!(c as any).y) this.contact(c.x, c.z, 0.5, 0.42, true, c.rot ?? 0); }
    if (this.floorPrints.length) this.root.add(contactShadows(this.floorPrints));
    this.defer(this.params.events.on('change', (e) => { this.drawStamp++; this.onParam(e.key, e.value); Experiment.control?.(this, null); }));
    this.defer(this.params.events.on('action', (k) => { this.drawStamp++; Experiment.control?.(this, k); this.onAction(k); }));
    this.root.traverse((o) => { if (!(o as THREE.Light).isLight || o.layers.mask === 1) o.layers.set(1); });
    if (this.def.sound) this.voice = ctx.audio.machine(this.def.sound, this.root);
    this.ready = true;
  }
  /** Called by the scheduler. */
  update(dt: number, info: FrameInfo): void {
    if (!this.ready) return;
    this.drawStamp++;
    if (this.stepPending > 0) { this.stepPending--; const h = (1 / 60) * this.speed; this.time += h; this.tick(h, info); }
    else if (!this.paused) { const h = Math.min(0.1, dt * this.speed); this.time += h; this.tick(h, info); }
    this.frame(info.realDt, info);
  }
  /** Called when the scheduler wakes the exhibit after `seconds` without updates. A simulation goes on from where it stopped; what is known in closed form is put to where it would be by now. */
  wake(seconds: number): void { if (this.ready && !this.paused && seconds > 0.2) { const h = seconds * this.speed; if (this.skip(h)) this.time += h; } }
  /** Moves the model ahead by any length of time at once. Returns false when the model cannot do that. */
  protected skip(_seconds: number): boolean { return false; }
  step(): void { Experiment.control?.(this, '$step'); this.paused = true; this.stepPending++; this.ctx?.consoles.markDirty(this); }
  reset(): void {
    Experiment.control?.(this, '$reset'); this.drawStamp++; this.params.resetAll(); this.paused = false; this.speed = 1; this.time = 0;
    for (const p of this.props) this.ctx.physics.resetProp(p);
    this.onReset(); this.ctx?.consoles.markDirty(this);
  }
  setQuality(q: QualityProfile): void { this.drawStamp++; if (this.ready) this.onQuality(q); }
  serialize(): SavedExperiment | null {
    const out: SavedExperiment = {}, p = this.params.toJSON(), s = this.getState();
    if (Object.keys(p).length) out.p = p;
    if (this.paused) out.paused = true;
    if (Math.abs(this.speed - 1) > 1e-3) out.speed = +this.speed.toFixed(3);
    if (s !== undefined) out.s = s;
    return Object.keys(out).length ? out : null;
  }
  deserialize(d: SavedExperiment | undefined): void {
    if (!d || typeof d !== 'object') return;
    this.drawStamp++; this.params.fromJSON(d.p);
    this.paused = !!d.paused;
    if (typeof d.speed === 'number') this.speed = Math.min(4, Math.max(0.1, d.speed));
    if (d.s !== undefined) { try { this.setState(d.s); } catch (e) { console.warn(`State of ${this.id} ignored`, e); } }
    this.ctx?.consoles.markDirty(this);
  }
  dispose(): void {
    this.onDispose();
    for (const f of this.cleanup.splice(0)) f();
    if (this.console) this.ctx.consoles.remove(this.console);
    this.voice?.stop();
    const shared = new Set<unknown>(this.ctx ? [this.ctx.atlas.material] : []);
    this.root.traverse((o: any) => {
      o.geometry?.dispose?.();
      const m = o.material as THREE.Material | undefined;
      if (m && !shared.has(m) && !isContactMaterial(m) && !this.ctx.lib.owns(m)) m.dispose();
    });
    this.root.removeFromParent();
    this.ready = false;
  }
}

export type ExperimentClass = new () => Experiment;
