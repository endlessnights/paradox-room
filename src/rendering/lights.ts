import * as THREE from 'three/webgpu';
import { UNREFLECTED } from './detail';
import type { LampSpec } from '../environment/architecture';
import type { DayState } from '../environment/daylight';

/** Sun, house lamps and the small pool of shadow-casting spots near the visitor. */
export class LightRig {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(0xffffff, 0);
  private lamps: { light: THREE.SpotLight; spec: LampSpec }[] = [];
  readonly keySpots: THREE.SpotLight[] = [];
  sunDirty = true;
  /** Off: no shadow map is drawn any more; the lamps and the sun then shine through everything. */
  shadows = true;

  constructor(specs: LampSpec[], shadowSize: number, keyCount: number) {
    this.group.name = 'lights';
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(shadowSize, shadowSize);
    s.shadow.camera.left = -48; s.shadow.camera.right = 48; s.shadow.camera.top = 40; s.shadow.camera.bottom = -40;
    s.shadow.camera.near = 5; s.shadow.camera.far = 190;
    s.shadow.bias = -0.0004; s.shadow.normalBias = 0.05; s.shadow.radius = 2.5;
    s.shadow.autoUpdate = false;
    s.target.position.set(0, 6, 0);
    this.group.add(s, s.target);
    for (const spec of specs) {
      const l = new THREE.SpotLight(spec.color, 0, spec.distance, spec.angle, spec.penumbra, 2);
      l.position.set(...spec.pos); l.target.position.set(...spec.target);
      this.group.add(l, l.target);
      this.lamps.push({ light: l, spec });
    }
    this.setKeyCount(keyCount);
    this.group.updateMatrixWorld(true);
  }

  setKeyCount(n: number): void {
    while (this.keySpots.length > n) { const l = this.keySpots.pop()!; this.group.remove(l, l.target); l.dispose(); }
    while (this.keySpots.length < n) {
      const l = new THREE.SpotLight(0xffe2bd, 0, 9, 0.5, 0.75, 2);
      l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; l.shadow.radius = 3;
      l.shadow.camera.near = 0.3; l.shadow.autoUpdate = false; l.shadow.camera.layers.enable(1); l.shadow.camera.layers.enable(UNREFLECTED);
      this.group.add(l, l.target); this.keySpots.push(l);
    }
  }

  apply(d: DayState, scale: { sun: number; warm: number; cool: number } = { sun: 1, warm: 1, cool: 1 }): void {
    const s = this.sun;
    s.color.copy(d.sunColor);
    s.intensity = d.sunI * scale.sun;
    s.position.copy(d.sunDir).multiplyScalar(95).add(s.target.position);
    s.updateMatrixWorld(); s.target.updateMatrixWorld();
    this.sunDirty = true;
    for (const { light, spec } of this.lamps) light.intensity = spec.intensity * (spec.group === 'lampsWarm' ? d.lampW * scale.warm : d.lampC * scale.cool);
  }
  update(): void {
    if (!this.shadows) { this.sunDirty = false; return; }
    if (this.sunDirty && this.sun.intensity > 0) { this.sun.shadow.needsUpdate = true; this.sunDirty = false; }
  }
}
