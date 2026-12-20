/**
 * Who is awake. A visitor stands at one exhibit for minutes, so the museum spends its time there:
 * every installation gets an activity level from what can be seen and from where the visitor is, and
 * each level has its own rate of simulation. Asleep they keep their state and cost nothing.
 *
 *   0 active    in use or right in front of the visitor: everything, every frame, never waits
 *   1 nearby    full detail, at most `nearHz` updates a second
 *   2 distant   `farHz` updates a second, within the budget that is left
 *   3 still     in sight but too far to see it move: the last picture stays
 *   4 dormant   out of sight: no drawing, no simulation, no uploads
 */
import * as THREE from 'three/webgpu';
import type { Experiment } from '../experiments/experiment';
import type { Physics } from '../physics/physics';
import type { Tier } from '../core/types';
import { ZoneView, cellAt, cellsOf, neighbours } from '../environment/zones';
import { bound, inZones, reachOf } from '../rendering/fastpath';

export type Level = 0 | 1 | 2 | 3 | 4;
export interface Entry {
  exp: Experiment; center: THREE.Vector3; radius: number; half: THREE.Vector3; tier: Tier; level: Level; distance: number; visible: boolean; misses: number; nextCheck: number; pending: number;
  /** Milliseconds of the last updates and their share per frame. */
  cost: number; lastCost: number; forced: boolean; touched: boolean; cells: string[] | null; since: number; slept: number; reached: boolean; primed: boolean;
  /** Stamp of the last placement of its parts in the world. */
  placed: number;
  /** Stamp of the last autosave. */
  saved: number;
}
export interface Activity {
  /** Metres around the visitor within which the nearest exhibit is fully active. */
  activeRadius: number;
  nearRadius: number;
  /** Beyond this an exhibit stands still. */
  stillRadius: number;
  nearHz: number; farHz: number;
  /** Milliseconds per frame for everything that is not active. */
  budget: number;
  /** Exhibits out of sight stop. Otherwise they go on slowly, within `backgroundBudget`. */
  pauseHidden: boolean; backgroundBudget: number;
  /** Wakes exhibits of the halls next door before they come into view. */
  prime: boolean;
  /** 0: only the angle of view counts, 1: walls and doorways too, 2: also checks for furniture and walls in the way. */
  culling: number;
  /** Diagnostics: every exhibit runs at full rate. */
  full: boolean;
}
/** Values the museum opens with. */
export const ACTIVITY: Activity = { activeRadius: 3.5, nearRadius: 16, stillRadius: 36, nearHz: 60, farHz: 15, budget: 4, pauseHidden: true, backgroundBudget: 1, prime: true, culling: 2, full: false };

/** Updates a second; 0 = every frame. */
export const hzFor = (level: Level, distance: number, a: Activity = ACTIVITY): number => (level === 0 || a.full ? 0 : level === 1 ? (distance > 9.5 ? a.nearHz / 2 : a.nearHz) : level === 2 ? (distance > 26 ? a.farHz / 2 : a.farHz) : Infinity);

/** Tier from distance, with hysteresis so exhibits do not flicker between tiers. */
export function tierFor(distance: number, visible: boolean, prev: Tier): Tier {
  if (!visible) return 'sleep';
  const k = (edge: number, inside: boolean) => edge + (inside ? 1 : 0);
  if (distance < k(6.5, prev === 'active')) return 'active';
  if (distance < k(16, prev === 'near' || prev === 'active')) return 'near';
  return 'far';
}
/** Activity level. `first` marks the exhibit nearest to the visitor. Leaving a level takes a metre or two more than entering it. */
export function levelFor(distance: number, visible: boolean, touched: boolean, first: boolean, prev: Level, a: Activity = ACTIVITY): Level {
  if (touched) return 0;
  if (!visible) return 4;
  if (first && distance < a.activeRadius + (prev === 0 ? 0.8 : 0)) return 0;
  if (distance < a.nearRadius + (prev <= 1 ? 1.5 : 0)) return 1;
  return distance < a.stillRadius + (prev <= 2 ? 2 : 0) ? 2 : 3;
}
/** Seconds an exhibit stays in a level before it may go down; waking up is immediate. */
export const SETTLE = 0.6;

export class Scheduler {
  readonly entries: Entry[] = [];
  tune: Activity = { ...ACTIVITY };
  lastMs = 0;
  activeCount = 0;
  /** Milliseconds of this frame by kind, and what the levels did since the start. */
  readonly stats = { active: 0, background: 0, waited: 0, transitions: 0, rays: 0, primed: 0, levels: [0, 0, 0, 0, 0] };
  /** Extra viewpoints (portal and reflection cameras) that also keep exhibits awake. */
  readonly viewpoints: THREE.Vector3[] = [];
  freeze = false;
  /** Keeps everything in the scene for one frame: the shadow of the sun is drawn from all of it. */
  showAll = false;
  /** Draw distance for exhibits. */
  maxDistance = 60;
  /** What the visitor's eye reaches through the doorways. */
  readonly view = new ZoneView();
  readonly frustum = new THREE.Frustum(); private proj = new THREE.Matrix4(); private eye = new THREE.Vector3(); private last = new THREE.Vector3(); private heading = new THREE.Vector3();
  private sphere = new THREE.Sphere(); private p = new THREE.Vector3(); private d = new THREE.Vector3();
  private order: Entry[] = [];
  private frameNo = 0; private clock = 0; private ahead = new Set<string>(); private aheadCell: string | null = null; private turn = 0;

  constructor(private physics: Physics) {}

  add(exp: Experiment): Entry {
    const { w, d, h } = exp.def.size;
    exp.root.updateWorldMatrix(true, false);
    const center = new THREE.Vector3(0, h / 2, 0).applyMatrix4(exp.root.matrixWorld);
    const box = new THREE.Box3(new THREE.Vector3(-w / 2, 0, -d / 2), new THREE.Vector3(w / 2, h, d / 2)).applyMatrix4(exp.root.matrixWorld), cells = exp.annex.length ? [] : cellsOf(box);
    const e: Entry = { exp, center, half: new THREE.Vector3(w / 2, h / 2, d / 2), radius: Math.hypot(w, d, h) / 2 + 0.9, tier: 'near', level: 1, distance: 0, visible: true, misses: 0, nextCheck: 0, pending: (this.entries.length % 8) / 60, cost: 0, lastCost: 0, forced: false, touched: false, cells: cells.length ? cells : null, since: 0, slept: 0, reached: true, primed: false, placed: -1, saved: -1 };
    if (!exp.annex.length) { bound(exp.root, reachOf(exp.root, center, e.radius)); inZones(exp.root, e.cells); }
    this.entries.push(e);
    return e;
  }
  remove(exp: Experiment): void { const i = this.entries.findIndex((e) => e.exp === exp); if (i >= 0) this.entries.splice(i, 1); }

  private reaches(e: Entry): boolean { for (const c of e.cells!) if (this.view.reaches(c, e.center, e.radius)) return true; return false; }
  private sees(from: THREE.Vector3, e: Entry): boolean {
    const { p, d } = this, q = e.exp.root.quaternion; this.stats.rays++;
    for (const k of SAMPLES) {
      p.set(k[0] * e.half.x, k[1] * e.half.y, k[2] * e.half.z).applyQuaternion(q).add(e.center);
      d.copy(p).sub(from); const l = d.length(); if (l < 0.01) return true; d.divideScalar(l);
      const hit = this.physics.raycast(from, d, l);
      if (hit === null || hit > l - e.radius * 0.95) return true;
    }
    return false;
  }

  update(camera: THREE.PerspectiveCamera, dt: number): void {
    this.frameNo++; this.clock += dt; const A = this.tune, S = this.stats, eye = this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), (camera as any).coordinateSystem);
    this.view.look(eye, this.frustum);
    this.heading.lerp(this.d.copy(eye).sub(this.last).divideScalar(Math.max(1e-3, dt)), 0.08); if (this.heading.lengthSq() > 900) this.heading.set(0, 0, 0); this.last.copy(eye);
    S.levels.fill(0); S.waited = S.rays = 0; S.active = S.background = 0;
    let checks = 14, first: Entry | null = null; const mirrors = this.viewpoints.length > 0;
    for (const e of this.entries) {
      e.distance = Math.max(0, eye.distanceTo(e.center) - e.radius * 0.6);
      const inRange = e.distance < this.maxDistance + (e.visible ? 1.5 : 0);
      // Rooms that can only be reached through a portal keep their exhibit awake while somebody is in there or looks in.
      let home = false, near = false; for (const b of e.exp.annex) { if (b.containsPoint(eye)) home = near = true; else for (const v of this.viewpoints) if (b.containsPoint(v)) near = true; }
      if (home) e.distance = Math.min(e.distance, 1);
      if (near) { e.misses = 0; e.nextCheck = this.frameNo + 4; }
      // Doorways first: a hall that no line of sight enters needs no rays at all.
      const was = e.reached;
      e.reached = e.cells === null || A.culling < 1 || e.distance < 2.5 || this.reaches(e); if (e.reached && !was) e.nextCheck = this.frameNo;
      if (inRange && A.culling > 1 && checks > 0 && this.frameNo >= e.nextCheck && (e.reached || mirrors)) {
        checks--;
        const seen = e.distance < 2.5 || (e.reached && this.sees(eye, e)) || this.viewpoints.some((v) => v.distanceTo(e.center) < 30 && this.sees(v, e));
        e.misses = seen ? 0 : e.misses + 1;
        e.nextCheck = this.frameNo + (seen ? 20 : e.distance < 18 ? 4 : 12);
      }
      const unoccluded = e.forced || near || A.full || (inRange && (A.culling < 2 || e.misses < 3));
      e.exp.root.visible = unoccluded || this.showAll;
      if (e.exp.console) e.exp.console.visible = unoccluded;
      e.visible = unoccluded && (e.forced || near || mirrors || e.distance < 3 || (e.reached && this.frustum.intersectsSphere(this.sphere.set(e.center, e.radius))));
      e.tier = e.forced ? 'active' : tierFor(e.distance, e.visible, e.tier);
      if (e.visible && e.exp.ready && (!first || e.distance < first.distance)) first = e;
    }
    const order = this.order; order.length = 0;
    for (const e of this.entries) {
      const next = A.full ? (e.visible ? levelFor(e.distance, true, true, true, e.level, A) : 1) : levelFor(e.distance, e.visible, e.forced || e.touched, e === first, e.level, A);
      if (next < e.level || (next > e.level && this.clock - e.since > SETTLE) || next === e.level) { if (next !== e.level) { S.transitions++; e.level = next; e.since = this.clock; e.primed = false; } } else if (!e.visible && e.level < 4 && e.tier === 'sleep') e.tier = 'far';
      S.levels[e.level]++;
      if (!e.exp.ready) continue;
      if (e.level < 3) order.push(e); else e.slept += dt;
    }
    this.lastMs = 0; this.activeCount = 0;
    if (this.freeze) return;
    order.sort(byNeed);
    const t0 = performance.now(); let others = 0;
    for (const e of order) {
      e.pending += dt;
      const hz = hzFor(e.level, e.distance, A); if (hz && e.pending + dt / 2 < 1 / hz) continue;
      // The active exhibit never waits; the others do when the budget is gone, but never longer than 1/4 s.
      if (e.level > 0 && !A.full && others > 0 && others + e.cost > A.budget && e.pending < 0.25) { S.waited++; continue; }
      const ms = this.run(e, hz ? hz * dt : 1); if (e.level > 0) { others += ms; S.background += ms; } else S.active += ms;
    }
    if (others < A.budget) this.idle(dt, A);
    this.lastMs = performance.now() - t0;
  }
  private run(e: Entry, share: number): number {
    const s = performance.now();
    if (e.slept > 0) { e.exp.wake(e.slept); e.slept = 0; }
    try { e.exp.update(Math.min(0.1, e.pending), { tier: e.tier === 'sleep' ? 'far' : e.tier, level: e.level, distance: e.distance, realDt: e.pending, frame: this.frameNo }); } catch (err) { console.error(`Exhibit ${e.exp.id} failed`, err); e.exp.ready = false; }
    const ms = performance.now() - s; e.cost += (ms - e.cost) * 0.1; e.lastCost = e.lastCost * 0.9 + ms * Math.min(1, share) * 0.1; e.pending = 0; this.activeCount++; return ms;
  }
  /** What is left of the budget wakes exhibits behind the next door, one a frame, and keeps hidden ones going if the settings ask for it. */
  private idle(dt: number, A: Activity): void {
    const n = this.entries.length; if (!n) return;
    if (A.prime) {
      const p = this.p.copy(this.eye).addScaledVector(this.heading, 1.5), c = cellAt(p.x, p.y, p.z) ?? this.view.cell;
      if (c !== this.aheadCell) { this.aheadCell = c; this.ahead.clear(); if (c) for (const k of [c, ...neighbours(c)]) this.ahead.add(k); }
      for (let i = 0; i < n; i++) { const e = this.entries[(this.frameNo + i) % n]; if (e.level < 3 || e.primed || e.slept < 4 || !e.exp.ready || !e.cells || !e.cells.some((k) => this.ahead.has(k)) || e.exp.paused) continue; e.primed = true; e.pending = 1 / 60; this.stats.background += this.run(e, 0); this.stats.primed++; return; }
    }
    if (!A.pauseHidden) {
      let spent = 0;
      for (let i = 0; i < n && spent < A.backgroundBudget; i++) { const e = this.entries[this.turn++ % n]; if (e.level < 3 || !e.exp.ready) continue; e.pending = Math.min(0.1, e.slept); if (e.pending < 0.09) continue; e.slept = 0; spent += this.run(e, dt); }
      this.stats.background += spent;
    }
  }
  /** Nearest exhibit to the visitor within `max` metres. */
  nearest(max = 5): Entry | null { let b: Entry | null = null; for (const e of this.entries) if (e.distance < max && (!b || e.distance < b.distance)) b = e; return b; }
}
const SAMPLES = [[0, 0, 0], [-0.9, 0.8, 0.8], [0.9, 0.8, 0.8], [-0.9, -0.2, -0.8], [0.9, -0.2, -0.8], [0, 0.95, 0]] as const;
/** The active ones first, then whoever has waited longest for its distance. */
const byNeed = (a: Entry, b: Entry): number => (a.level === 0 ? 0 : 1) - (b.level === 0 ? 0 : 1) || a.distance / (1 + a.pending * 20) - b.distance / (1 + b.pending * 20);
