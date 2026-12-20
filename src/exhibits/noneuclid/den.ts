import * as THREE from 'three/webgpu';
import { TSL } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { ModelKit } from '../../geometry/kit';
import type { ExperimentContext } from '../../experiments/experiment';
import type { MaterialLibrary } from '../../materials/library';

/** Depth of the hidden rooms below the museum. Nobody gets there except through a portal. */
export const DEEP = -60;
export interface Lamp { at: [number, number, number]; color: number; power: number; range?: number }

/**
 * A room outside the building. It has its own lamps: the materials are copies of
 * the museum's materials that listen only to them, so sun and halls do not leak in.
 */
export class Den {
  readonly group = new THREE.Group();
  readonly lib: MaterialLibrary;
  private lights: { l: THREE.Light; power: number }[] = [];
  private own: THREE.Material[] = [];
  dim = 1;

  /** `origin` is in world space, the axes of the room are the world axes. */
  constructor(private ctx: ExperimentContext, root: THREE.Object3D, origin: [number, number, number], lamps: Lamp[], sky: [number, number, number] = [0xfff0dc, 0x5a4534, 0.55]) {
    root.updateWorldMatrix(true, false);
    this.group.applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(new THREE.Matrix4().makeTranslation(...origin)));
    root.add(this.group); this.group.updateWorldMatrix(true, false);
    const h = new THREE.HemisphereLight(sky[0], sky[1], sky[2]); this.lights.push({ l: h, power: sky[2] });
    for (const q of lamps) { const l = new THREE.PointLight(q.color, q.power, q.range ?? 12, 1.6); l.position.set(q.at[0] + origin[0], q.at[1] + origin[1], q.at[2] + origin[2]); this.lights.push({ l, power: q.power }); }
    for (const { l } of this.lights) l.updateMatrixWorld(true);
    const node = TSL.lights(this.lights.map((x) => x.l)), cache = new Map<string, THREE.Material>(), base = ctx.lib;
    const copy = (m: THREE.Material) => { if ((m as any).isMeshBasicNodeMaterial) return m; const c = m.clone() as any; c.lightsNode = node; c.name = m.name; this.own.push(c); return c as THREE.Material; };
    this.lib = Object.create(base, {
      get: { value: (n: string) => { let m = cache.get(n); if (!m) cache.set(n, (m = copy(base.get(n)))); return m; } },
      solid: { value: (...a: [number, number?, number?, number?]) => { const key = a.join(); let m = cache.get(key); if (!m) cache.set(key, (m = copy(base.solid(...a)))); return m; } },
    }) as MaterialLibrary;
  }
  kit(): ModelKit { return new ModelKit(this.lib, this.ctx.atlas); }
  /** An anchor for a portal: y = 0 is the sill, +z points into the room. */
  door(x: number, y: number, z: number, rotY: number): THREE.Object3D { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.y = rotY; this.group.add(o); return o; }
  box(a: [number, number, number], b: [number, number, number]): THREE.Box3 { return new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b)).applyMatrix4(this.group.matrixWorld); }
  /** Keeps the rooms equally bright whatever the hall outside does to the exposure. */
  update(): void { for (const { l, power } of this.lights) l.intensity = power * GLOW.value * this.dim; }
  dispose(): void { for (const m of this.own) m.dispose(); }
}
