/** Gallery spotlights with live soft shadows, handed to the exhibits nearest to the visitor. */
import * as THREE from 'three/webgpu';
import type { Entry, Scheduler } from '../scheduler/scheduler';
import type { DayState } from '../environment/daylight';
import { GLOW } from './adapt';

interface Slot { light: THREE.SpotLight; owner: Entry | null; level: number; power: number }

export class KeySpots {
  private slots: Slot[];
  /** The lamps of the second and third exhibit renew their shadows once in so many frames. */
  every = 4;
  on = true;
  private day = 1; private frame = 0;
  constructor(lights: THREE.SpotLight[]) { this.slots = lights.map((light) => ({ light, owner: null, level: 0, power: 1 })); }
  apply(d: DayState): void { this.day = 0.35 + 0.65 * d.lampW; }
  update(s: Scheduler, dt: number): void {
    const want = s.entries.filter((e) => e.visible && e.distance < 9 && (e.exp.def.spot ?? 1) > 0 && e.exp.ready).sort((a, b) => a.distance - b.distance).slice(0, this.slots.length);
    this.frame++;
    for (const [i, sl] of this.slots.entries()) {
      const keep = sl.owner !== null && want.includes(sl.owner);
      sl.level += ((keep ? 1 : 0) - sl.level) * (1 - Math.exp(-(keep ? 3 : 9) * dt));
      if (!keep && sl.level < 0.02) {
        sl.owner = want.find((e) => !this.slots.some((o) => o.owner === e)) ?? null;
        if (sl.owner) this.aim(sl, sl.owner); else { sl.level = 0; sl.light.intensity = 0; }
      }
      if (sl.owner) {
        // The lamp is as bright on the object whatever its height, and eases off when the eye has adapted to the dark.
        sl.light.intensity = sl.level * this.day * 26 * sl.power * Math.min(1.5, Math.max(0.45, GLOW.value / 0.5)) * (sl.owner.exp.def.spot ?? 1);
        // the lamp of the nearest exhibit follows every movement, the others take turns
        sl.light.shadow.needsUpdate = this.on && sl.level > 0.01 && (sl.owner === want[0] || (this.frame + i) % this.every === 0 || sl.level < 0.2);
      }
    }
  }
  private aim(sl: Slot, e: Entry): void {
    const { w, d, h } = e.exp.def.size, l = sl.light, r = Math.max(w, d) / 2, top = e.center.y - h / 2;
    const up = Math.min(Math.max(h + 1.4, 3.4), 4.9);
    const c = e.exp.def.console, side = c && c.x < 0 ? 1 : -1; // over the shoulder that is free of the console, so the plaque is not washed out
    const at = new THREE.Vector3(side * Math.min(1.1, r * 0.8), 0, Math.min(1.6, d / 2 + 0.7)).applyQuaternion(e.exp.root.quaternion);
    l.position.set(e.center.x + at.x, top + up, e.center.z + at.z);
    l.target.position.set(e.center.x, top + Math.min(1.1, h * 0.45), e.center.z);
    const dist = l.position.distanceTo(l.target.position);
    l.angle = Math.min(0.85, Math.atan((r + 0.55) / dist) + 0.06); l.distance = dist + 5; sl.power = Math.min(1.4, (dist / 3.6) ** 2);
    l.updateMatrixWorld(); l.target.updateMatrixWorld();
  }
}
