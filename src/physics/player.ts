import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';
import { GROUP, collisionGroups, type Physics } from './physics';
import { settings } from '../settings/settings';
import { Emitter } from '../core/events';

const HEIGHT = 1.78, RADIUS = 0.28, EYE = 1.66;
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _m = new THREE.Matrix4();

/**
 * First-person visitor: a kinematic capsule with smooth stairs, free flight,
 * and an arbitrary "up" direction for the gravity rooms.
 */
export class Player {
  readonly events = new Emitter<{ step: { speed: number }; land: number }>();
  readonly position = new THREE.Vector3(0, 0, 21); // feet
  readonly velocity = new THREE.Vector3();
  readonly up = new THREE.Vector3(0, 1, 0);
  private targetUp = new THREE.Vector3(0, 1, 0);
  yaw = 0;
  pitch = 0;
  fly = false;
  noclip = false;
  enabled = true;
  grounded = false;
  readonly input = { x: 0, y: 0, z: 0, run: false };
  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private ctrl: RAPIER.KinematicCharacterController;
  private frame = new THREE.Quaternion(); // rotates +Y to `up`
  private vUp = 0;
  private bob = 0;
  private bobAmp = 0;
  private eyeLag = 0;
  private stride = 0;

  constructor(private physics: Physics) {
    const w = physics.world;
    this.body = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = w.createCollider(RAPIER.ColliderDesc.capsule(HEIGHT / 2 - RADIUS, RADIUS).setCollisionGroups(collisionGroups(GROUP.PLAYER, GROUP.WORLD)), this.body);
    this.ctrl = w.createCharacterController(0.02);
    this.ctrl.enableAutostep(0.34, 0.15, false);
    this.ctrl.enableSnapToGround(0.35);
    this.ctrl.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    this.ctrl.setApplyImpulsesToDynamicBodies(true);
    this.sync();
  }

  private sync(): void {
    _v.copy(this.position).addScaledVector(this.up, HEIGHT / 2 + 0.02);
    this.body.setTranslation(_v, true); this.body.setNextKinematicTranslation(_v);
    this.body.setRotation(this.frame, true);
    this.physics.world.propagateModifiedBodyPositionsToColliders(); // physics steps less often than frames are drawn
  }
  teleport(p: THREE.Vector3, yaw = this.yaw, pitch = this.pitch): void {
    this.position.copy(p); this.yaw = yaw; this.pitch = pitch; this.vUp = 0; this.velocity.set(0, 0, 0); this.eyeLag = 0; this.sync();
  }
  /** Points the camera at a world position. */
  lookAt(target: THREE.Vector3): void {
    const d = target.clone().sub(this.eye(new THREE.Vector3())).applyQuaternion(this.frame.clone().invert()).normalize();
    this.yaw = Math.atan2(-d.x, -d.z); this.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
  }
  look(dx: number, dy: number): void {
    const k = 0.0021 * settings.get('sensitivity');
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k * (settings.get('invertY') ? -1 : 1), -1.54, 1.54);
  }
  /** Smoothly changes the direction of gravity for the visitor. */
  setUp(v: THREE.Vector3, instant = false): void { this.targetUp.copy(v).normalize(); if (instant) { this.up.copy(this.targetUp); this.updateFrame(this.up); } }

  private updateFrame(next: THREE.Vector3): void {
    _q.setFromUnitVectors(_v.set(0, 1, 0).applyQuaternion(this.frame), next);
    this.frame.premultiply(_q).normalize();
  }
  /** Transforms the visitor rigidly (used by portals). */
  transform(m: THREE.Matrix4): void {
    const rot = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    m.decompose(p, rot, s);
    const eye = this.eye(new THREE.Vector3()).applyMatrix4(m);
    this.frame.premultiply(rot); this.up.applyQuaternion(rot); this.targetUp.applyQuaternion(rot); this.velocity.applyQuaternion(rot);
    this.position.copy(eye).addScaledVector(this.up, -(EYE + this.eyeLag));
    this.sync();
  }
  eye(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.position).addScaledVector(this.up, EYE + this.eyeLag); }

  update(dt: number): void {
    if (this.up.distanceToSquared(this.targetUp) > 1e-8) {
      const next = this.up.clone().lerp(this.targetUp, 1 - Math.exp(-7 * dt)).normalize();
      if (next.distanceToSquared(this.targetUp) < 1e-5) next.copy(this.targetUp);
      this.updateFrame(next); this.up.copy(next);
    }
    const speed = (this.input.run ? 5.4 : 2.7) * (this.fly ? 1.8 : 1), i = this.input;
    _q.setFromAxisAngle(_v.set(0, 1, 0), this.yaw);
    _f.set(0, 0, -1).applyQuaternion(_q); _r.set(1, 0, 0).applyQuaternion(_q);
    if (this.fly) _f.set(0, Math.sin(this.pitch), 0).addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(_q), Math.cos(this.pitch));
    const wish = new THREE.Vector3().addScaledVector(_f, i.z).addScaledVector(_r, i.x);
    if (this.fly) wish.y += i.y;
    if (wish.lengthSq() > 1) wish.normalize();
    wish.multiplyScalar(this.enabled ? speed : 0).applyQuaternion(this.frame);
    this.velocity.lerp(wish, 1 - Math.exp(-(this.fly ? 5 : 11) * dt));
    const move = this.velocity.clone().multiplyScalar(dt);
    if (!this.fly) { this.vUp = this.grounded ? -0.6 : Math.max(-22, this.vUp - 12 * dt); move.addScaledVector(this.up, this.vUp * dt); } else this.vUp = 0;
    if (this.noclip && this.fly) { this.position.add(move); this.grounded = false; } // no floor underfoot: no steps, no bobbing
    else {
      this.ctrl.setUp(this.up);
      this.ctrl.computeColliderMovement(this.collider, move, undefined, collisionGroups(GROUP.PLAYER, GROUP.WORLD));
      const c = this.ctrl.computedMovement(), was = this.grounded, fall = this.vUp;
      this.grounded = !this.fly && this.ctrl.computedGrounded();
      const before = _v.copy(this.position), rise = c.x * this.up.x + c.y * this.up.y + c.z * this.up.z;
      this.position.set(before.x + c.x, before.y + c.y, before.z + c.z);
      // Stairs: the body snaps, the eye follows smoothly.
      if (this.grounded && was) this.eyeLag -= THREE.MathUtils.clamp(rise, -0.4, 0.4);
      if (this.grounded && !was && fall < -3) { this.eyeLag -= Math.min(0.28, -fall * 0.025); this.events.emit('land', -fall); }
    }
    this.eyeLag *= Math.exp(-11 * dt);
    if (this.position.y < -200) this.teleport(new THREE.Vector3(0, 0.1, 21));
    this.sync();
    const planar = this.velocity.length();
    const walking = this.grounded && planar > 0.4;
    this.bobAmp += ((walking ? Math.min(1, planar / 3) : 0) - this.bobAmp) * (1 - Math.exp(-8 * dt));
    if (walking) {
      this.bob += dt * (3.2 + planar * 1.25);
      this.stride += planar * dt;
      if (this.stride > (planar > 4 ? 1.15 : 0.78)) { this.stride = 0; this.events.emit('step', { speed: planar }); }
    }
  }

  applyTo(camera: THREE.PerspectiveCamera): void {
    const bob = settings.get('headBob') ? this.bobAmp : 0;
    this.eye(camera.position).addScaledVector(this.up, Math.sin(this.bob * 2) * 0.012 * bob);
    camera.quaternion.copy(this.frame).multiply(_q.setFromEuler(new THREE.Euler(this.pitch, this.yaw, Math.sin(this.bob) * 0.0016 * bob, 'YXZ')));
    _m.compose(camera.position, camera.quaternion, _v.set(1, 1, 1));
    camera.updateMatrixWorld();
  }
  forward(out = new THREE.Vector3()): THREE.Vector3 { return out.set(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')).applyQuaternion(this.frame); }
}
