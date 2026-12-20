/** Solid fractals followed by rays inside an ordinary mesh, and a camera that flies close to their surface. */
import { perView } from '../../rendering/fastpath';
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../../rendering/tsl';
import { GLOW } from '../../rendering/adapt';
import { L, t } from '../../core/i18n';
import { localDepth } from '../../visual/raymarch';
import { INK, Screen } from '../../visual/screen';
import type { ExperimentContext } from '../../experiments/experiment';
import { dice } from '../../science/selfSimilar';
import { big } from './common';

const { Fn, If, Loop, Break, Discard, vec2, vec3, vec4, float, int, uniform, normalize, min, max, abs, dot, reflect, length, mix, smoothstep, select, sqrt, positionLocal } = TSL;

export interface FractalHit { p: N; n: N; v: N; trap: N; ao: N; shadow: N; cut: N; t: N; steps: N }
export interface FractalLook {
  /** Half extents of a box, or the radius of a ball, in metres. */
  box?: [number, number, number]; ball?: number;
  /** Metres per unit of the formula. */
  unit: number;
  /** vec4(distance, three numbers for colouring) in units of the formula. */
  map: (p: N) => N;
  /** Albedo of a hit. */
  albedo: (h: FractalHit) => N;
  gloss?: number; relax?: number; ao?: number;
}
/** `plane` keeps the part with dot(p, n) < d. All lengths except the box are in units of the formula. */
export class FractalSolid {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>;
  readonly steps = uniform(90, 'int'); readonly shade = uniform(14, 'int');
  readonly plane = uniform(new THREE.Vector4(0, 1, 0, 1e3)); readonly unit: N; readonly power = uniform(0.8);

  /** 1 = the visitor flies inside and carries a lamp; `reach` = how far the lamp shines. */
  readonly lamp = uniform(0); readonly reach = uniform(1);
  constructor(readonly o: FractalLook) {
    this.unit = uniform(o.unit); const inv = new THREE.Matrix4(), q = new THREE.Vector3(), v2 = new THREE.Vector2();
    // the eye in the space of the formula is computed in 64 bits; in world coordinates 32 bits would be spent on the position of the building
    const eye = perView(uniform(new THREE.Vector3())).onObjectUpdate(({ object, camera }: any, self: any) => self.value.copy(q.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv.copy(object.matrixWorld).invert()).divideScalar(this.unit.value)));
    const pix = perView(uniform(0.001)).onObjectUpdate(({ camera, renderer }: any) => (2 / camera.projectionMatrix.elements[5] / Math.max(200, renderer.getDrawingBufferSize(v2).y)) * 0.85);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }), map = Fn(([p]: N[]) => vec4(o.map(p))), size = float(o.ball ?? 1).div(this.unit), half = vec3(...(o.box ?? [1, 1, 1])).div(this.unit);
    const ray = () => {
      const ro = eye, rd = normalize(positionLocal.div(this.unit).sub(ro)).toVar();
      if (o.ball) { const b = dot(ro, rd).toVar(), h = sqrt(b.mul(b).sub(dot(ro, ro).sub(size.mul(size))).max(0)).toVar(); return { ro, rd, near: max(b.negate().sub(h), 0).toVar(), far: h.sub(b).toVar() }; }
      const i = vec3(1).div(select(abs(rd).lessThan(1e-7), vec3(1e-7), rd)).toVar(), a = half.negate().sub(ro).mul(i), b = half.sub(ro).mul(i), lo = min(a, b), hi = max(a, b); return { ro, rd, near: max(max(lo.x, lo.y), max(lo.z, 0)).toVar(), far: min(min(hi.x, hi.y), hi.z).toVar() };
    };
    const side = (p: N): N => dot(p, this.plane.xyz).sub(this.plane.w);
    const march = Fn(() => {
      const { ro, rd, near, far } = ray(), t0 = near.add(1e-6).toVar(), hit = float(-1).toVar(), used = float(0).toVar(), cut = float(0).toVar();
      Loop({ start: int(0), end: this.steps, type: 'int', condition: '<' }, () => {
        const p = ro.add(rd.mul(t0)).toVar(), s = side(p).toVar(), d = map(p).x.toVar(), e = t0.mul(pix).add(1.5e-7).toVar();
        If(max(d, s).lessThan(e), () => { hit.assign(t0); cut.assign(select(s.greaterThan(d).and(s.greaterThan(e.mul(-4))), 1, 0)); Break(); });
        t0.addAssign(max(d.mul(o.relax ?? 1), s).max(e.mul(0.5))); used.addAssign(1); If(t0.greaterThan(far), () => { Break(); });
      });
      // out of steps in a narrow gap: inside the fractal this is dusk, not a hole into the hall
      If(hit.lessThan(0).and(t0.lessThan(far)).and(this.lamp.greaterThan(0.5)), () => { hit.assign(t0); });
      return vec4(hit, used, cut, 0);
    });
    const r = march().toVar(), w = ray(), p = w.ro.add(w.rd.mul(r.x)).toVar(); m.depthNode = localDepth(p.mul(this.unit)).clamp(0.000001, 0.999999);
    m.colorNode = Fn(() => {
      Discard(r.x.lessThan(0)); const cutFace = r.z.greaterThan(0.5), e = r.x.mul(pix).mul(1.1).add(3e-7).toVar(), k = vec2(1, -1), f = (q: N) => map(p.add(q.mul(e))).x;
      const g = k.xyy.mul(f(k.xyy)).add(k.yyx.mul(f(k.yyx))).add(k.yxy.mul(f(k.yxy))).add(k.xxx.mul(f(k.xxx))).toVar(), n = select(cutFace, this.plane.xyz, g.div(max(length(g), 1e-12))).toVar(), v = w.rd.negate(), c = map(p).toVar();
      const s = min(float(o.ao ?? 0.06), r.x.mul(0.22)).toVar(), ao = float(0).toVar(), a = float(1).toVar(); for (let i = 1; i <= 3; i++) { const h = s.mul(i * i * 0.5), q = p.add(n.mul(h)); ao.addAssign(h.sub(max(map(q).x, side(q)).min(h)).div(s).mul(a)); a.mulAssign(0.45); }
      const occ = float(1).sub(ao.mul(0.62)).clamp(0.03, 1).toVar(), key = normalize(vec3(0.5, 0.85, 0.42)), sh = float(1).toVar(), l = e.mul(5).add(s.mul(0.05)).toVar();
      Loop({ start: int(0), end: this.shade, type: 'int', condition: '<', name: 'j' }, () => { const q = p.add(n.mul(e.mul(3))).add(key.mul(l)).toVar(), d = max(map(q).x, side(q)); sh.assign(min(sh, d.mul(10).div(l))); l.addAssign(d.clamp(s.mul(0.06), s.mul(2.2))); If(sh.lessThan(0.02).or(l.greaterThan(s.mul(16))), () => { Break(); }); });
      const h: FractalHit = { p, n, v, trap: c.yzw, ao: occ, shadow: smoothstep(0, 1, sh).toVar(), cut: r.z, t: r.x, steps: r.y }, alb = vec3(o.albedo(h)).toVar();
      const dif = dot(n, key).max(0).mul(h.shadow), fill = dot(n, normalize(vec3(-0.65, 0.1, 0.55))).mul(0.5).add(0.5), sky = n.y.mul(0.5).add(0.5), hv = normalize(key.add(v)), spec = dot(n, hv).max(0).pow(40).mul(h.shadow), fr = float(1).sub(dot(n, v).max(0)).pow(4), rf = reflect(v.negate(), n), gl = o.gloss ?? 0.5;
      const hall = alb.mul(vec3(1, 0.9, 0.74).mul(dif).mul(1.9).add(vec3(0.26, 0.4, 0.66).mul(fill).mul(0.42).mul(occ)).add(mix(vec3(0.2, 0.11, 0.06), vec3(0.4, 0.46, 0.56), sky).mul(0.5).mul(occ))).add(vec3(1, 0.93, 0.8).mul(spec).mul(gl)).add(mix(vec3(0.1, 0.07, 0.05), vec3(0.7, 0.8, 0.95), smoothstep(-0.2, 0.9, rf.y)).mul(occ).mul(fr.mul(0.6).add(0.04)).mul(gl));
      // headlamp: warm and close, the distance sinks into blue dusk
      const far = r.x.div(this.reach), near = float(1).div(far.mul(far).mul(2.2).add(0.55)), face = dot(n, v).max(0), torch = alb.mul(vec3(1.05, 0.88, 0.68).mul(face.mul(0.9).add(0.1)).mul(near).mul(occ.mul(0.75).add(0.25).mul(occ)).mul(6).add(vec3(0.2, 0.32, 0.6).mul(fill).mul(occ).mul(0.9)).add(vec3(0.9, 0.5, 0.25).mul(dif).mul(0.35))).add(vec3(1, 0.85, 0.6).mul(face.pow(30)).mul(near).mul(occ).mul(0.22 * gl)), dusk = vec3(0.02, 0.036, 0.08);

      return mix(hall, mix(dusk, torch, TSL.exp(far.mul(-0.4)))
, this.lamp).mul(this.power).mul(GLOW);
    })();
    const R = o.ball ?? 1; this.mesh = new THREE.Mesh(o.ball ? new THREE.SphereGeometry(R * 1.012, 48, 32) : new THREE.BoxGeometry(...o.box!.map((x) => x * 2)), m); this.mesh.name = 'fractal-solid'; this.mesh.castShadow = false;
  }
  /** Steps by quality and distance. */
  budget(quality: number, distance: number, full: number, inside = false): void { const k = inside ? 2 : distance < 3.5 ? 1 : distance < 8 ? 0.75 : distance < 15 ? 0.5 : 0.36; this.steps.value = Math.round(full * quality * k); this.shade.value = distance < 8 ? Math.round(16 * Math.min(1, quality)) : 0; }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** The widest empty room inside a figure and the longest view from it. `limit` = half size of the cube to search. */
export function hall(distance: (p: THREE.Vector3) => number, limit: number, tries = 2600): { at: THREE.Vector3; look: THREE.Vector3 } {
  const r = dice(4711), at = new THREE.Vector3(), q = new THREE.Vector3(), look = new THREE.Vector3(0, 0, -1), d = new THREE.Vector3(); let best = -1, far = -1;
  for (let i = 0; i < tries; i++) { q.set(r() * 2 - 1, (r() * 2 - 1) * 0.6, r() * 2 - 1).multiplyScalar(limit); const f = distance(q); if (f > best) { best = f; at.copy(q); } }
  for (let i = 0; i < 160; i++) { const y = (r() * 2 - 1) * 0.45, a = r() * Math.PI * 2, s = Math.sqrt(1 - y * y); d.set(s * Math.cos(a), y, s * Math.sin(a)); let t = best * 0.9; for (let k = 0; k < 40; k++) { q.copy(at).addScaledVector(d, t); if (Math.max(Math.abs(q.x), Math.abs(q.y), Math.abs(q.z)) > limit) break; const f = distance(q); t += f; if (f < best * 0.01) break; } if (t > far) { far = t; look.copy(at).addScaledVector(d, t); } }
  return { at, look };
}
export interface FlightPlan {
  /** Space of the formula to world space. */
  matrix: () => THREE.Matrix4;
  /** Free distance around a point, in units of the formula; the section plane must not count. */
  distance: (p: THREE.Vector3) => number;
  /** Where the flight begins and what it looks at. */
  start: () => { at: THREE.Vector3; look: THREE.Vector3 };
  /** Nearest approach that 32-bit numbers still draw cleanly. */
  min: number;
  /** The camera turns back beyond this distance from the origin. */
  bound: number;
  speed: () => number;
  /** Size of the whole figure in units of the formula; only for the read-out. */
  span: number;
  /** Drift without keys pressed, e.g. along a path. Adds to `p`; returns the direction to look, or null. */
  cruise?: (p: THREE.Vector3, dt: number, free: number) => void;
}
/** Free flight through a fractal: mouse to look, the walking keys to fly. The nearer the surface, the slower. */
export class Flight {
  readonly p = new THREE.Vector3(); on = false; private fresh = false; private v = new THREE.Vector3(); private keep = { yaw: 0, pitch: 0, at: new THREE.Vector3() }; private gauge: Screen; free = 1; private idle = 0; private deepest = 1;
  constructor(private ctx: ExperimentContext, root: THREE.Object3D, private o: FlightPlan) {
    this.gauge = new Screen(0.24, 0.058, 3600, 10); const g = this.gauge.mesh; g.material.depthTest = false; g.material.transparent = true; g.material.opacity = 0.88; g.renderOrder = 90; g.visible = false; g.frustumCulled = false; root.add(g);
  }
  update(cam: THREE.PerspectiveCamera, dt: number): void {
    const P = this.ctx.player, M = this.o.matrix(), q = new THREE.Quaternion(), s = new THREE.Vector3(), o = new THREE.Vector3(); M.decompose(o, q, s);
    if (!this.on) { this.on = true; this.keep = { yaw: P.yaw, pitch: P.pitch, at: P.position.clone() }; const b = this.o.start(); this.p.copy(b.at); this.v.set(0, 0, 0); this.idle = 9; this.deepest = 1; const d = b.look.clone().sub(b.at).normalize().applyQuaternion(q); P.yaw = Math.atan2(-d.x, -d.z); P.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)); }
    this.fresh = true; cam.up.set(0, 1, 0); cam.quaternion.setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
    const free = (this.free = this.o.distance(this.p)), i = P.input, iq = q.clone().invert(), wish = new THREE.Vector3(i.x, 0, -i.z).applyQuaternion(cam.quaternion).add(new THREE.Vector3(0, i.y, 0)).applyQuaternion(iq); if (wish.lengthSq() > 1) wish.normalize();
    this.idle = wish.lengthSq() > 0 ? 0 : this.idle + dt; const pace = Math.min(free, this.o.span * 0.2) * this.o.speed() * (i.run ? 2.2 : 1) + this.o.min * 0.4; this.v.lerp(wish.multiplyScalar(pace), 1 - Math.exp(-dt * 5));
    if (this.idle > 2.5) this.o.cruise?.(this.p, dt, free);
    // never nearer than `min`: what would be lost is taken off, and the rest of the motion slides along the surface
    const next = this.p.clone().addScaledVector(this.v, dt), e = Math.max(this.o.min * 0.3, free * 0.02), D = (x: number, y: number, z: number) => this.o.distance(new THREE.Vector3(next.x + x, next.y + y, next.z + z)), d = D(0, 0, 0);
    if (d < this.o.min) { const n = new THREE.Vector3(D(e, 0, 0) - D(-e, 0, 0), D(0, e, 0) - D(0, -e, 0), D(0, 0, e) - D(0, 0, -e)); if (n.lengthSq() > 0) next.addScaledVector(n.normalize(), (this.o.min - d) * 1.02); else next.copy(this.p); if (this.o.distance(next) < this.o.min * 0.5) next.copy(this.p); }
    if (next.length() > this.o.bound) next.setLength(this.o.bound); this.p.copy(next); cam.position.copy(this.p).applyMatrix4(M); this.deepest = Math.min(this.deepest, free);
    const g = this.gauge.mesh, par = g.parent!, wp = new THREE.Vector3(0, -0.165, -0.28).applyQuaternion(cam.quaternion).add(cam.position); g.visible = true; g.position.copy(par.worldToLocal(wp)); g.quaternion.copy(cam.quaternion).premultiply(par.getWorldQuaternion(new THREE.Quaternion()).invert()); g.rotateX(-0.25);
    this.gauge.draw(dt, (c, W, H) => {
      const f = H / 100, lim = THREE.MathUtils.clamp(Math.log(this.o.span / Math.max(free, this.o.min)) / Math.log(this.o.span / this.o.min), 0, 1), stop = free < this.o.min * 1.6; c.textBaseline = 'middle'; c.textAlign = 'left'; c.font = `700 ${25 * f}px "PT Sans Narrow", sans-serif`; c.fillStyle = INK.amber;
      c.fillText(`${t(L('до стены', 'to the wall'))} ${big(free / this.o.span, 2)} ${t(L('от размера фигуры', 'of the whole figure'))}`, 12 * f, 22 * f); c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(12 * f, 44 * f, W - 24 * f, 13 * f); c.fillStyle = stop ? INK.red : INK.teal; c.fillRect(12 * f, 44 * f, (W - 24 * f) * lim, 13 * f);
      c.fillStyle = stop ? INK.red : INK.text; c.font = `500 ${20 * f}px "PT Sans Narrow", sans-serif`; c.fillText(t(stop ? L('ближе нельзя: у 32-битных чисел кончились цифры', 'no nearer: 32-bit numbers have run out of digits') : L('WASD и мышь: лететь. V: вернуться', 'WASD and mouse: fly. V: back')), 12 * f, 79 * f);
    });
  }
  /** Call once per frame: gives the visitor his old line of sight back after landing. Returns true during the flight. */
  settle(): boolean {
    if (this.on && !this.fresh) { this.on = false; this.gauge.mesh.visible = false; const P = this.ctx.player; if (P.position.distanceTo(this.keep.at) < 0.4) { P.yaw = this.keep.yaw; P.pitch = this.keep.pitch; } }
    this.fresh = false; return this.on;
  }
  dispose(): void { this.gauge.dispose(); }
}
