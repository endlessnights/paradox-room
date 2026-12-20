/**
 * Decides which exhibits are visible, how often each one is simulated and what
 * to skip when the frame budget is spent. Hidden exhibits keep their state and
 * cost nothing.
 */
import * as THREE from 'three/webgpu';
import type { Experiment } from '../experiments/experiment';
import type { Physics } from '../physics/physics';
import type { Tier } from '../core/types';

export interface Entry { exp: Experiment; center: THREE.Vector3; radius: number; half: THREE.Vector3; tier: Tier; distance: number; visible: boolean; misses: number; nextCheck: number; pending: number; lastCost: number; forced: boolean }

/** Simulate every n-th frame. Simulated time is not lost: the skipped time is handed over at the next update. */
export const rateFor = (tier: Tier, distance: number): number => (tier === 'active' ? 1 : tier === 'near' ? (distance > 9.5 ? 2 : 1) : tier === 'far' ? (distance > 26 ? 8 : 4) : Infinity);

/** Tier from distance, with hysteresis so exhibits do not flicker between tiers. */
export function tierFor(distance: number, visible: boolean, prev: Tier): Tier {
  if (!visible) return 'sleep';
  const k = (edge: number, inside: boolean) => edge + (inside ? 1 : 0);
  if (distance < k(6.5, prev === 'active')) return 'active';
  if (distance < k(16, prev === 'near' || prev === 'active')) return 'near';
  return 'far';
}

export class Scheduler {
  readonly entries: Entry[] = [];
  /** Milliseconds of CPU simulation per frame. */
  budget = 7;
  lastMs = 0;
  activeCount = 0;
  /** Extra viewpoints (portal and reflection cameras) that also keep exhibits awake. */
  readonly viewpoints: THREE.Vector3[] = [];
  freeze = false;
  /** Draw distance for exhibits. */
  maxDistance = 60;
  private frustum = new THREE.Frustum();
  private frameNo = 0;

  constructor(private physics: Physics) {}

  add(exp: Experiment): Entry {
    const { w, d, h } = exp.def.size;
    exp.root.updateWorldMatrix(true, false);
    const center = new THREE.Vector3(0, h / 2, 0).applyMatrix4(exp.root.matrixWorld);
    const e: Entry = { exp, center, half: new THREE.Vector3(w / 2, h / 2, d / 2), radius: Math.hypot(w, d, h) / 2 + 0.9, tier: 'near', distance: 0, visible: true, misses: 0, nextCheck: 0, pending: 0, lastCost: 0, forced: false };
    this.entries.push(e);
    return e;
  }
  remove(exp: Experiment): void { const i = this.entries.findIndex((e) => e.exp === exp); if (i >= 0) this.entries.splice(i, 1); }

  private sees(from: THREE.Vector3, e: Entry): boolean {
    const p = new THREE.Vector3(), d = new THREE.Vector3(), q = e.exp.root.quaternion;
    for (const [x, y, z] of [[0, 0, 0], [-0.9, 0.8, 0.8], [0.9, 0.8, 0.8], [-0.9, -0.2, -0.8], [0.9, -0.2, -0.8], [0, 0.95, 0]]) {
      p.set(x * e.half.x, y * e.half.y, z * e.half.z).applyQuaternion(q).add(e.center);
      d.copy(p).sub(from); const l = d.length(); if (l < 0.01) return true; d.divideScalar(l);
      const hit = this.physics.raycast(from, d, l);
      if (hit === null || hit > l - e.radius * 0.95) return true;
    }
    return false;
  }

  update(camera: THREE.PerspectiveCamera, dt: number): void {
    this.frameNo++;
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), (camera as any).coordinateSystem);
    const sphere = new THREE.Sphere();
    let checks = 14;
    for (const e of this.entries) {
      e.distance = Math.max(0, eye.distanceTo(e.center) - e.radius * 0.6);
      const inRange = e.distance < this.maxDistance;
      // Rooms that can only be reached through a portal keep their exhibit awake while somebody is in there or looks in.
      const home = e.exp.annex.some((b) => b.containsPoint(eye)), near = home || e.exp.annex.some((b) => this.viewpoints.some((v) => b.containsPoint(v)));
      if (home) e.distance = Math.min(e.distance, 1);
      if (near) { e.misses = 0; e.nextCheck = this.frameNo + 4; }
      if (inRange && checks > 0 && this.frameNo >= e.nextCheck) {
        checks--;
        const seen = e.distance < 2.5 || this.sees(eye, e) || this.viewpoints.some((v) => v.distanceTo(e.center) < 30 && this.sees(v, e));
        e.misses = seen ? 0 : e.misses + 1;
        e.nextCheck = this.frameNo + (seen ? 20 : e.distance < 18 ? 4 : 12);
      }
      const unoccluded = e.forced || near || (inRange && e.misses < 3);
      e.exp.root.visible = unoccluded;
      if (e.exp.console) e.exp.console.visible = unoccluded;
      const inView = unoccluded && (e.forced || near || this.viewpoints.length > 0 || e.distance < 3 || this.frustum.intersectsSphere(sphere.set(e.center, e.radius)));
      e.visible = inView;
      e.tier = tierFor(e.distance, inView, e.tier);
      if (e.forced) e.tier = 'active';
    }
    this.lastMs = 0; this.activeCount = 0;
    if (this.freeze) return;
    const order = this.entries.filter((e) => e.tier !== 'sleep' && e.exp.ready).sort((a, b) => a.distance - b.distance);
    const t0 = performance.now();
    for (const e of order) {
      e.pending += dt;
      const rate = rateFor(e.tier, e.distance), due = rate === 1 || (this.frameNo + this.entries.indexOf(e)) % rate === 0;
      const spent = performance.now() - t0;
      // The closest exhibit always runs; others wait when the budget is gone, but never longer than 1/4 s.
      if (!due || (spent > this.budget && e !== order[0] && e.pending < 0.25)) continue;
      const s = performance.now();
      try { e.exp.update(Math.min(0.1, e.pending), { tier: e.tier, distance: e.distance, realDt: e.pending, frame: this.frameNo }); } catch (err) { console.error(`Exhibit ${e.exp.id} failed`, err); e.exp.ready = false; }
      e.lastCost = e.lastCost * 0.9 + ((performance.now() - s) / rate) * 0.1;
      e.pending = 0; this.activeCount++;
    }
    this.lastMs = performance.now() - t0;
  }
  /** Nearest exhibit to the visitor within `max` metres. */
  nearest(max = 5): Entry | null { let b: Entry | null = null; for (const e of this.entries) if (e.distance < max && (!b || e.distance < b.distance)) b = e; return b; }
}
