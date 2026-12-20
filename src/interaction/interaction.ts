import * as THREE from 'three/webgpu';
import type { Physics, Prop } from '../physics/physics';
import type { Player } from '../physics/player';
import type { L10n } from '../core/types';
import { L } from '../core/i18n';
import { Emitter } from '../core/events';

export type Cursor = 'press' | 'turn' | 'grab' | 'drag' | 'read';
export interface DragInfo { dx: number; dy: number; ray: THREE.Ray; fine: boolean; point: THREE.Vector3 }

/** Anything in the scene the visitor can touch. Bounds are in the object's local space. */
export interface Interactable {
  object: THREE.Object3D;
  box?: THREE.Box3;
  radius?: number;
  cursor: Cursor;
  hint?: L10n | (() => L10n);
  reach?: number;
  enabled?: boolean;
  onHover?(on: boolean): void;
  onPress?(info: DragInfo): void;
  onDrag?(info: DragInfo): void;
  onRelease?(): void;
  onWheel?(steps: number, fine: boolean): void;
}

const _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _p = new THREE.Vector3(), _c = new THREE.Vector3(), _sphere = new THREE.Sphere();

/** Pointer, reach and grabbing. One ray per frame, tested against simple bounds. */
export class Interaction {
  readonly events = new Emitter<{ hover: Interactable | null; press: Interactable; release: Interactable; grab: Prop; drop: Prop }>();
  private items = new Set<Interactable>();
  hovered: Interactable | null = null;
  active: Interactable | null = null;
  held: Prop | null = null;
  private holdDist = 1.1;
  private holdRot = new THREE.Quaternion();
  rotating = false;
  readonly ray = new THREE.Ray();
  private hitPoint = new THREE.Vector3();
  enabled = true;
  /** Last word on a press: a group demonstration keeps participants' hands off the controls. */
  gate: ((i: Interactable) => boolean) | null = null;
  /** Offset of the hand from the middle of the view while something is dragged with a locked pointer, in device units. */
  readonly aim = new THREE.Vector2();

  constructor(private camera: THREE.PerspectiveCamera, private physics: Physics, private player: Player) {}

  add(i: Interactable): () => void { this.items.add(i); return () => this.remove(i); }
  remove(i: Interactable): void { this.items.delete(i); if (this.hovered === i) this.setHover(null); if (this.active === i) this.active = null; }
  get count(): number { return this.items.size; }

  /** Registers a pickable physics object. */
  addProp(prop: Prop, radius = 0.12, hint: L10n = L('взять', 'pick up')): () => void {
    return this.add({ object: prop.mesh, radius, cursor: 'grab', hint, reach: 2.6, onPress: () => this.grab(prop) });
  }

  private setHover(i: Interactable | null): void {
    if (i === this.hovered) return;
    this.hovered?.onHover?.(false); this.hovered = i; i?.onHover?.(true); this.events.emit('hover', i);
  }
  private info(dx: number, dy: number, fine: boolean): DragInfo { return { dx, dy, ray: this.ray, fine, point: this.hitPoint }; }

  private free = true;
  private point(p: THREE.Vector2): void { this.ray.direction.set(p.x, p.y, 0.5).unproject(this.camera).sub(this.ray.origin).normalize(); }

  /** `ndc` is null while the pointer is locked (screen centre is used). */
  update(dt: number, ndc: THREE.Vector2 | null): void {
    const cam = this.camera;
    this.ray.origin.setFromMatrixPosition(cam.matrixWorld);
    if (!this.active) this.aim.set(0, 0);
    this.point(ndc ?? this.aim); this.free = ndc !== null;
    if (this.held) this.carry(dt);
    if (this.active || this.held || !this.enabled) { if (!this.active) this.setHover(null); return; }
    let best: Interactable | null = null, bestD = Infinity;
    for (const i of this.items) {
      if (i.enabled === false) continue;
      const reach = i.reach ?? 2.8, o = i.object;
      _p.setFromMatrixPosition(o.matrixWorld);
      const pad = i.box ? i.box.getBoundingSphere(_sphere).radius + _sphere.center.length() : i.radius ?? 0.1;
      if (_p.distanceToSquared(this.ray.origin) > (reach + pad * 2) ** 2) continue;
      _inv.copy(o.matrixWorld).invert(); _ray.copy(this.ray).applyMatrix4(_inv);
      const hit = i.box ? _ray.intersectBox(i.box, _c) : _ray.intersectSphere(_sphere.set(_c.set(0, 0, 0).clone(), i.radius ?? 0.1), _c);
      if (!hit) continue;
      const d = _c.applyMatrix4(o.matrixWorld).distanceTo(this.ray.origin);
      if (d < bestD && d < reach) { best = i; bestD = d; this.hitPoint.copy(_c); }
    }
    if (best) { const wall = this.physics.raycast(this.ray.origin, this.ray.direction, bestD); if (wall !== null && wall < bestD - 0.75) best = null; }
    this.setHover(best);
  }

  /** Returns true when the press was consumed by something in the scene. */
  press(fine = false): boolean {
    if (this.held) { this.drop(); return true; }
    const i = this.hovered;
    if (!i || !this.enabled) return false;
    if (this.gate && !this.gate(i)) return true;
    this.active = i; i.onPress?.(this.info(0, 0, fine)); this.events.emit('press', i);
    if (this.held) this.active = null;
    return true;
  }
  /** Returns true when the movement was used, so the camera must not turn. */
  move(dx: number, dy: number, fine: boolean): boolean {
    if (this.held && this.rotating) {
      const q = new THREE.Quaternion().setFromAxisAngle(_p.set(0, 1, 0), dx * 0.008).multiply(new THREE.Quaternion().setFromAxisAngle(_c.set(1, 0, 0), dy * 0.008));
      this.holdRot.premultiply(q); return true;
    }
    if (this.active?.onDrag) {
      // a locked pointer has no place of its own, so the hand moves instead of the view
      if (!this.free && this.active.cursor !== 'drag') { this.aim.set(THREE.MathUtils.clamp(this.aim.x + (dx * 2) / (globalThis.innerWidth || 1600), -0.95, 0.95), THREE.MathUtils.clamp(this.aim.y - (dy * 2) / (globalThis.innerHeight || 900), -0.95, 0.95)); this.point(this.aim); }
      this.active.onDrag(this.info(dx, dy, fine)); return this.active?.cursor !== 'drag';
    }
    return false;
  }
  release(): void { if (this.active) { const a = this.active; this.active = null; a.onRelease?.(); this.events.emit('release', a); } }
  wheel(steps: number, fine: boolean): boolean {
    if (this.held) { this.holdDist = THREE.MathUtils.clamp(this.holdDist - steps * 0.12, 0.45, 2.6); return true; }
    const i = this.active ?? this.hovered;
    if (i?.onWheel) { i.onWheel(steps, fine); return true; }
    return false;
  }

  grab(prop: Prop): void {
    this.held = prop; prop.body.wakeUp(); prop.body.setGravityScale(0, true);
    this.holdDist = THREE.MathUtils.clamp(_p.copy(prop.mesh.position).distanceTo(this.ray.origin), 0.55, 1.6);
    this.holdRot.copy(this.camera.quaternion).invert().multiply(prop.mesh.quaternion);
    this.events.emit('grab', prop);
  }
  drop(): void {
    const p = this.held; if (!p) return;
    this.held = null; this.rotating = false; p.body.setGravityScale(1, true); this.events.emit('drop', p);
  }
  private carry(dt: number): void {
    const b = this.held!.body, t = b.translation(), goal = _p.copy(this.ray.origin).addScaledVector(this.ray.direction, this.holdDist);
    const k = Math.min(14, 1 / Math.max(dt, 1 / 120));
    b.setLinvel({ x: (goal.x - t.x) * k, y: (goal.y - t.y) * k, z: (goal.z - t.z) * k }, true);
    const r = b.rotation(), q = this.camera.quaternion.clone().multiply(this.holdRot).multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w).invert());
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const ang = 2 * Math.acos(Math.min(1, q.w)), s = Math.sqrt(1 - q.w * q.w) || 1;
    b.setAngvel(ang < 1e-3 ? { x: 0, y: 0, z: 0 } : { x: (q.x / s) * ang * 12, y: (q.y / s) * ang * 12, z: (q.z / s) * ang * 12 }, true);
    if (goal.distanceTo(new THREE.Vector3(t.x, t.y, t.z)) > 2.2) this.drop();
    void this.player;
  }
}

/** Intersection of a ray with a plane given by point and normal, or null. */
export function rayPlane(ray: THREE.Ray, point: THREE.Vector3, normal: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 | null {
  const d = ray.direction.dot(normal);
  if (Math.abs(d) < 1e-5) return null;
  const t = out.copy(point).sub(ray.origin).dot(normal) / d;
  return t < 0 ? null : out.copy(ray.origin).addScaledVector(ray.direction, t);
}
