import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';
import type { ColliderSpec } from '../geometry/kit';

export type Rapier = typeof RAPIER;
export type FloorMaterial = 'stone' | 'wood' | 'metal' | 'carpet';
/** Collision groups: membership << 16 | filter. */
export const GROUP = { WORLD: 0x0001, PLAYER: 0x0002, PROP: 0x0004, SENSOR: 0x0008 };
const groups = (member: number, filter: number) => (member << 16) | filter;

export interface Prop { mesh: THREE.Object3D; body: RAPIER.RigidBody; home: { p: THREE.Vector3; q: THREE.Quaternion }; onMove?: () => void; id: string }

/** Rapier world: static building, exhibit housings and loose objects. */
export class Physics {
  readonly world: RAPIER.World;
  readonly props: Prop[] = [];
  private acc = 0;
  private constructor(readonly R: Rapier) { this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.world.timestep = 1 / 60; }
  static async create(): Promise<Physics> { await RAPIER.init(); return new Physics(RAPIER); }

  /** Adds static colliders; `matrix` places exhibit-local specs in the world. Returns a remover. */
  addStatic(specs: ColliderSpec[], matrix?: THREE.Matrix4): () => void {
    const out: RAPIER.Collider[] = [], m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (const c of specs) {
      m.compose(p.set(...c.center), q.set(...c.quat), s.set(1, 1, 1));
      if (matrix) m.premultiply(matrix);
      m.decompose(p, q, s);
      const d = c.kind === 'box' ? RAPIER.ColliderDesc.cuboid(c.size[0] / 2, c.size[1] / 2, c.size[2] / 2) : RAPIER.ColliderDesc.cylinder(c.size[1] / 2, c.size[0]);
      d.setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setFriction(0.8).setCollisionGroups(groups(GROUP.WORLD, 0xffff));
      out.push(this.world.createCollider(d));
    }
    return () => { for (const c of out) if (this.world.getCollider(c.handle)) this.world.removeCollider(c, false); };
  }

  /** Registers a loose object the visitor can pick up. The mesh must be a child of the scene root. */
  addProp(id: string, mesh: THREE.Object3D, shape: { kind: 'ball'; r: number } | { kind: 'box'; size: [number, number, number] } | { kind: 'hull'; points: Float32Array }, density = 600, restitution = 0.2): Prop {
    mesh.updateMatrixWorld(true);
    const p = mesh.getWorldPosition(new THREE.Vector3()), q = mesh.getWorldQuaternion(new THREE.Quaternion());
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setCcdEnabled(true).setLinearDamping(0.15).setAngularDamping(0.4).setCanSleep(true));
    const d = shape.kind === 'ball' ? RAPIER.ColliderDesc.ball(shape.r) : shape.kind === 'box' ? RAPIER.ColliderDesc.cuboid(shape.size[0] / 2, shape.size[1] / 2, shape.size[2] / 2) : RAPIER.ColliderDesc.convexHull(shape.points) ?? RAPIER.ColliderDesc.ball(0.05);
    d.setDensity(density).setRestitution(restitution).setFriction(0.6).setCollisionGroups(groups(GROUP.PROP, GROUP.WORLD | GROUP.PROP));
    this.world.createCollider(d, body);
    const prop: Prop = { id, mesh, body, home: { p, q } };
    this.props.push(prop);
    return prop;
  }
  resetProp(p: Prop): void { p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); p.body.setTranslation(p.home.p, true); p.body.setRotation(p.home.q, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); p.body.setAngvel({ x: 0, y: 0, z: 0 }, true); }

  step(dt: number): void {
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= this.world.timestep) { this.world.step(); this.acc -= this.world.timestep; }
    for (const p of this.props) {
      if (p.body.isSleeping()) continue;
      const t = p.body.translation(), r = p.body.rotation();
      if (t.y < -20) { this.resetProp(p); continue; }
      p.mesh.position.set(t.x, t.y, t.z); p.mesh.quaternion.set(r.x, r.y, r.z, r.w); p.mesh.updateMatrixWorld();
      p.onMove?.();
    }
  }

  /** Distance to the first static hit along a ray, or null. */
  raycast(o: THREE.Vector3, d: THREE.Vector3, max: number): number | null {
    const hit = this.world.castRay(new RAPIER.Ray(o, d), max, true, undefined, groups(0xffff, GROUP.WORLD));
    return hit ? hit.timeOfImpact : null;
  }
  debugLines(): { vertices: Float32Array; colors: Float32Array } { return this.world.debugRender(); }
}
export { groups as collisionGroups };
