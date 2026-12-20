/**
 * Seamless portals. A portal is an opening whose surface shows the scene from a
 * second, rigidly moved camera. Nested views are rendered deepest first, so a
 * portal seen through a portal is geometrically correct up to the depth limit of
 * the quality profile; deeper ones are painted with fog.
 */
import { viewReady } from './views';
import * as THREE from 'three/webgpu';
import { TSL, type N } from './tsl';
import type { QualityProfile } from '../settings/settings';
import type { Player } from '../physics/player';

const { texture, screenUV, uniform, color, mix } = TSL;
const BLANK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); BLANK.needsUpdate = true;

export interface PortalOptions {
  width: number; height: number;
  /** Semicircular top. */
  arch?: boolean;
  /** Visitors can walk through. */
  walk?: boolean;
  /** Colour of the deepest, not rendered, level. */
  fog?: number;
  /** Extra scaling of the visitor for "bigger inside" doors is intentionally not offered: space stays metric. */
  maxDepth?: number;
  /** Only rendered when the visitor is closer than this. */
  range?: number;
  /** For doorways that stand free: only seen from the front, so a second portal can look the other way. */
  oneSided?: boolean;
  /** Stands behind glass: colliders in front of it do not hide it. */
  behindGlass?: boolean;
  onCross?: () => void;
}

export class Portal {
  /** World transform taking the space in front of this portal to the space behind the exit. */
  readonly link = new THREE.Matrix4();
  readonly mesh: THREE.Mesh;
  readonly targets: THREE.RenderTarget[] = [];
  readonly map: N;
  readonly fogMix = uniform(1);
  enabled = true;
  visible = false;
  readonly o: Required<Omit<PortalOptions, 'onCross'>> & Pick<PortalOptions, 'onCross'>;
  private inv = new THREE.Matrix4();
  side = 0;

  /** `frame` is centred on the sill: x across, y up, +z towards the visitor. */
  constructor(readonly frame: THREE.Object3D, readonly exit: THREE.Object3D, o: PortalOptions) {
    this.o = { arch: false, walk: true, fog: 0x0a0d12, maxDepth: 4, range: 24, oneSided: false, behindGlass: false, ...o };
    const { width: w, height: h } = this.o, s = new THREE.Shape();
    if (this.o.arch) { const r = w / 2; s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0); } else { s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath(); }
    // A shallow box: while the eye passes the plane its inner walls keep covering the view.
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false, curveSegments: 32 }); g.translate(0, 0, -0.14);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    this.map = texture(BLANK, screenUV);
    m.colorNode = mix(this.map.rgb, color(this.o.fog), this.fogMix);
    m.toneMapped = true; m.fog = false;
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'portal'; this.mesh.renderOrder = -1; this.mesh.layers.set(1);
    frame.add(this.mesh);
    this.refresh();
  }
  refresh(): void {
    this.frame.updateWorldMatrix(true, false); this.exit.updateWorldMatrix(true, false);
    this.inv.copy(this.frame.matrixWorld).invert();
    this.link.copy(this.exit.matrixWorld).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(this.inv);
  }
  /** Position in the portal frame. */
  local(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 { return out.copy(p).applyMatrix4(this.inv); }
  inside(l: THREE.Vector3, margin = 0): boolean { return Math.abs(l.x) < this.o.width / 2 + margin && l.y > -0.3 - margin && l.y < this.o.height + margin; }
  dispose(): void { for (const t of this.targets) t.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}

const _l = new THREE.Vector3(), _e = new THREE.Vector3(), _n = new THREE.Vector3(), _size = new THREE.Vector2(), _q = new THREE.Vector4(), _clip = new THREE.Vector4();

export class PortalSystem {
  readonly portals: Portal[] = [];
  /** Virtual eye positions of the portals rendered this frame; the scheduler keeps what they see awake. */
  readonly viewpoints: THREE.Vector3[] = [];
  rendered = 0;
  /** Temporary ceiling for views inside views. */
  depthLimit = 9;
  onCamera: (c: THREE.Camera) => void = () => {};
  private cams: THREE.PerspectiveCamera[] = [];
  private quality!: QualityProfile;
  private prevEye = new THREE.Vector3();
  private hasPrev = false;
  onTeleport: (link: THREE.Matrix4) => void = () => {};

  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene) {}
  setQuality(q: QualityProfile): void { this.quality = q; for (const p of this.portals) { for (const t of p.targets) t.dispose(); p.targets.length = 0; } }

  /** One-way portal. Two-way doors are made with `pair`. */
  add(frame: THREE.Object3D, exit: THREE.Object3D, o: PortalOptions): Portal { const p = new Portal(frame, exit, o); this.portals.push(p); return p; }
  pair(a: THREE.Object3D, b: THREE.Object3D, o: PortalOptions): [Portal, Portal] { return [this.add(a, b, o), this.add(b, a, o)]; }
  remove(p: Portal): void { const i = this.portals.indexOf(p); if (i >= 0) this.portals.splice(i, 1); p.dispose(); }

  /** Moves the visitor when the eye passes an opening. Call after the player update. */
  cross(player: Player): boolean {
    const eye = player.eye(_e);
    let crossed = false;
    if (this.hasPrev && this.prevEye.distanceToSquared(eye) < 4) for (const p of this.portals) {
      if (!p.enabled || !p.o.walk) continue;
      const a = p.local(this.prevEye, new THREE.Vector3()), b = p.local(eye, _l);
      if (a.z > 0 && b.z <= 0 && p.inside(b, 0.05) && p.inside(a, 0.4)) { player.transform(p.link); this.onTeleport(p.link); p.o.onCross?.(); crossed = true; break; }
    }
    player.eye(this.prevEye); this.hasPrev = true;
    return crossed;
  }

  private cam(i: number): THREE.PerspectiveCamera { while (this.cams.length <= i) { const c = new THREE.PerspectiveCamera(); c.matrixAutoUpdate = false; this.onCamera(c); this.cams.push(c); } return this.cams[i]; }
  private virtual(level: number, base: THREE.PerspectiveCamera, p: Portal): THREE.PerspectiveCamera {
    const c = this.cam(level);
    c.coordinateSystem = base.coordinateSystem; (c as any)._reversedDepth = (base as any)._reversedDepth;
    c.near = base.near; c.far = base.far; c.fov = base.fov; c.aspect = base.aspect; c.layers.mask = base.layers.mask;
    c.matrix.multiplyMatrices(p.link, base.matrixWorld); c.matrix.decompose(c.position, c.quaternion, c.scale);
    c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.matrixWorldAutoUpdate = false;
    c.projectionMatrix.copy(level === 0 ? base.projectionMatrix : this.baseProjection);
    // Clip everything between the virtual eye and the exit plane (Lengyel's oblique near plane).
    const n = _n.set(0, 0, 1).transformDirection(p.exit.matrixWorld), at = _l.setFromMatrixPosition(p.exit.matrixWorld);
    const eyeDist = _e.setFromMatrixPosition(c.matrixWorld).sub(at).dot(n);
    if (eyeDist < -0.08) {
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, at.addScaledVector(n, -0.01)).applyMatrix4(c.matrixWorldInverse);
      const e = c.projectionMatrix.elements; _clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      _q.set((Math.sign(_clip.x) + e[8]) / e[0], (Math.sign(_clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      _clip.multiplyScalar(1 / _clip.dot(_q));
      e[2] = _clip.x; e[6] = _clip.y; e[10] = this.renderer.coordinateSystem === THREE.WebGPUCoordinateSystem ? _clip.z : _clip.z + 1; e[14] = _clip.w;
    }
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    return c;
  }
  private baseProjection = new THREE.Matrix4();

  private visibleFrom(cam: THREE.PerspectiveCamera, p: Portal, range: number): boolean {
    _e.setFromMatrixPosition(cam.matrixWorld); p.local(_e, _l);
    if (_l.z <= 0 || _l.length() > range) return false;
    // corners in clip space: reject when all are outside one side
    const vp = new THREE.Matrix4().multiplyMatrices(this.baseProjection, cam.matrixWorldInverse).multiply(p.frame.matrixWorld);
    let l = 0, r = 0, t = 0, b = 0, back = 0; const v = new THREE.Vector4(), { width: w, height: h } = p.o;
    for (const [x, y] of [[-w / 2, 0], [w / 2, 0], [-w / 2, h], [w / 2, h]]) { v.set(x, y, 0, 1).applyMatrix4(vp); if (v.w < 0) back++; if (v.x < -v.w) l++; if (v.x > v.w) r++; if (v.y < -v.w) b++; if (v.y > v.w) t++; }
    return back < 4 && (_l.z < 0.6 || (l < 4 && r < 4 && t < 4 && b < 4));
  }

  /** Renders the views of all portals in sight. `occluded` lets the caller drop portals behind walls. */
  render(camera: THREE.PerspectiveCamera, occluded: (p: Portal) => boolean): void {
    this.viewpoints.length = 0; this.rendered = 0;
    this.baseProjection.copy(camera.projectionMatrix);
    this.turn(null);
    const list = this.portals.filter((p) => { p.visible = p.enabled && p.mesh.visible && this.isShown(p) && this.visibleFrom(camera, p, p.o.range) && !occluded(p); p.fogMix.value = 1; p.map.value = BLANK; return p.visible; });
    if (!list.length) { this.turn(camera); return; }
    const r = this.renderer, oldT = r.getRenderTarget(), oldMrt = r.getMRT(), oldClear = r.autoClear;
    r.setMRT(null); r.autoClear = true;
    r.getDrawingBufferSize(_size);
    // With several openings in view the recursion budget is shared.
    const depth = Math.max(1, Math.min(this.quality.portalDepth, this.depthLimit, list.length > 2 ? 2 : 9));
    list.sort((a, b) => a.local(_e.setFromMatrixPosition(camera.matrixWorld), new THREE.Vector3()).length() - b.local(_e, new THREE.Vector3()).length());
    const near = list.slice(0, 4).filter((p) => this.level(p, camera, 0, Math.min(depth, p.o.maxDepth)));
    for (const p of near) { p.map.value = p.targets[0].texture; p.fogMix.value = 0; }
    this.turn(camera); r.setRenderTarget(oldT); r.setMRT(oldMrt); r.autoClear = oldClear;
  }
  /** One-sided portals are drawn only for eyes in front of them. */
  private turn(cam: THREE.Camera | null): void { for (const q of this.portals) if (q.o.oneSided) q.mesh.visible = !cam || q.local(_e.setFromMatrixPosition(cam.matrixWorld), _l).z > -0.002; }
  private isShown(p: Portal): boolean { let o: THREE.Object3D | null = p.frame; while (o) { if (!o.visible) return false; o = o.parent; } return true; }
  private target(p: Portal, i: number): THREE.RenderTarget {
    const s = this.quality.portalScale * (i ? 0.75 : 1), w = Math.max(64, Math.round(_size.x * s)), h = Math.max(64, Math.round(_size.y * s));
    if (!p.targets[i]) p.targets[i] = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, samples: i ? 0 : this.quality.msaa, depthBuffer: true });
    if (p.targets[i].width !== w || p.targets[i].height !== h) p.targets[i].setSize(w, h);
    return p.targets[i];
  }
  private level(p: Portal, base: THREE.PerspectiveCamera, level: number, depth: number): boolean {
    const c = this.virtual(level, base, p), snapshot = { proj: c.projectionMatrix.clone() };
    this.viewpoints.push(new THREE.Vector3().setFromMatrixPosition(c.matrixWorld));
    // What does this view see of the portals themselves?
    this.turn(null);
    const nested = this.portals.filter((q) => q.enabled && q.mesh.visible && this.isShown(q) && this.visibleFrom(c, q, 18));
    const shown = new Map<Portal, THREE.Texture | null>();
    for (const q of nested) {
      if (level + 1 < depth && (q === p || nested.length <= 2)) { const ok = this.level(q, c, level + 1, depth); c.projectionMatrix.copy(snapshot.proj); shown.set(q, ok ? q.targets[level + 1].texture : null); } else shown.set(q, null);
    }
    for (const q of this.portals) { const t = shown.get(q); q.fogMix.value = t ? 0 : 1; q.map.value = t ?? BLANK; } // never keep a texture bound that may be the target of this pass
    this.turn(c);
    // The virtual eye looks out through the exit: whatever portal hangs in that very opening must not block the view.
    const here = this.portals.filter((q) => q.mesh.visible && _l.setFromMatrixPosition(q.frame.matrixWorld).distanceToSquared(_e.setFromMatrixPosition(p.exit.matrixWorld)) < 1e-3); for (const q of here) q.mesh.visible = false;
    const hidden = this.narrow(p, _e.setFromMatrixPosition(c.matrixWorld));
    const rt = this.target(p, level), ok = viewReady(this.renderer, this.scene, c, rt);
    if (ok) { this.renderer.setRenderTarget(rt); this.renderer.render(this.scene, c); }
    for (const o of hidden) o.visible = true;
    for (const q of here) q.mesh.visible = true;
    this.rendered++; return ok;
  }
  /** Large groups of the building with their world spheres; a portal draws only those that show through its opening. */
  cullables: () => Iterable<{ o: THREE.Object3D; s: THREE.Sphere }> = () => [];
  /** Shadow maps refresh during the first pass that needs them; nothing may be missing from the scene then. */
  shadowsPending: () => boolean = () => false;
  /** Hides whatever lies outside the pyramid from the virtual eye through the exit. Returns what was hidden. */
  private narrow(p: Portal, eye: THREE.Vector3): THREE.Object3D[] {
    if (this.shadowsPending()) return [];
    const m = p.exit.matrixWorld, n = new THREE.Vector3(0, 0, 1).transformDirection(m), at = new THREE.Vector3().setFromMatrixPosition(m), planes = [new THREE.Plane().setFromNormalAndCoplanarPoint(n, at)], { width: w, height: h } = p.o;
    if (planes[0].distanceToPoint(eye) < -0.15) {
      const q = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(m)), mid = new THREE.Vector3(0, h / 2, 0).applyMatrix4(m);
      for (let i = 0; i < 4; i++) { const k = new THREE.Plane().setFromCoplanarPoints(eye, q[i], q[(i + 1) % 4]); if (k.distanceToPoint(mid) < 0) k.negate(); planes.push(k); }
    }
    const out: THREE.Object3D[] = [];
    for (const { o, s } of this.cullables()) if (o.visible && planes.some((k) => k.distanceToPoint(s.center) < -s.radius)) { o.visible = false; out.push(o); }
    return out;
  }
  memory(): number { let b = 0; for (const p of this.portals) for (const t of p.targets) b += t.width * t.height * 8 * (1 + t.samples) + t.width * t.height * 4; return b; }
}

