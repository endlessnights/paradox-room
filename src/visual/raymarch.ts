/** Ray-marched solids and volumes that live in the scene like any other mesh (correct depth, occlusion, portals). */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';
import { GLOW } from '../rendering/adapt';

const { Fn, If, Loop, Break, Discard, vec2, vec3, vec4, float, int, uniform, normalize, min, max, abs, dot, cross, length, mix, smoothstep, select, varying, positionLocal, modelWorldMatrix, modelWorldMatrixInverse, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, screenCoordinate, interleavedGradientNoise, reflect, exp, color } = TSL;
void cross; void color; void vec2;

/** Ray of the current fragment in the local space of the mesh: origin, unit direction, entry and exit of a box of the given half size. */
export function localRay(half: N): { ro: N; rd: N; near: N; far: N } {
  const ro = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz).toVar(), rd = normalize(positionLocal.sub(ro)).toVar();
  const inv = vec3(1).div(select(abs(rd).lessThan(1e-6), vec3(1e-6), rd)).toVar(), t0 = half.negate().sub(ro).mul(inv), t1 = half.sub(ro).mul(inv), lo = min(t0, t1), hi = max(t0, t1);
  return { ro, rd, near: max(max(lo.x, lo.y), max(lo.z, 0)).toVar(), far: min(min(hi.x, hi.y), hi.z).toVar() };
}
/** Depth buffer value of a local point. */
export const localDepth = (p: N): N => { const c = cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(p, 1)))); return TSL.Fn((_: unknown, b: any) => { const d = c.z.div(c.w); return b.renderer.coordinateSystem === THREE.WebGPUCoordinateSystem ? d : d.mul(0.5).add(0.5); })(); };

/** Studio lighting for things that are not lit by the hall: warm key, cool fill, rim and a soft reflection. `v` points to the eye. */
export function studio(n: N, v: N, albedo: N, o: { ao?: N | number; shadow?: N | number; gloss?: number; key?: [number, number, number]; power?: number } = {}): N {
  const k = normalize(vec3(...(o.key ?? [0.55, 0.8, 0.45]))), ao = typeof o.ao === 'number' || o.ao === undefined ? float(o.ao ?? 1) : o.ao, sh = typeof o.shadow === 'number' || o.shadow === undefined ? float(o.shadow ?? 1) : o.shadow;
  const dif = dot(n, k).max(0).mul(sh), fill = dot(n, normalize(vec3(-0.6, 0.15, 0.5))).mul(0.5).add(0.5), sky = n.y.mul(0.5).add(0.5), h = normalize(k.add(v)), spec = dot(n, h).max(0).pow(48).mul(sh), fr = float(1).sub(dot(n, v).max(0)).pow(4), r = reflect(v.negate(), n);
  const light = vec3(1.0, 0.9, 0.74).mul(dif).mul(1.5).add(vec3(0.28, 0.4, 0.62).mul(fill).mul(0.34).mul(ao)).add(mix(vec3(0.16, 0.1, 0.07), vec3(0.4, 0.46, 0.56), sky).mul(0.5).mul(ao));
  const env = mix(vec3(0.1, 0.07, 0.05), vec3(0.75, 0.85, 1), smoothstep(-0.2, 0.9, r.y)).mul(ao);
  return albedo.mul(light).add(vec3(1, 0.93, 0.8).mul(spec).mul(o.gloss ?? 0.5)).add(env.mul(fr.mul(0.7).add(0.04)).mul(o.gloss ?? 0.5)).mul(o.power ?? 0.8).mul(GLOW);
}

export interface SolidOptions {
  /** Full extents of the box that contains the solid, metres. */
  size: [number, number, number];
  /** Signed distance in metres; returns vec2(distance, trap) where trap is free for colouring. Must be an ordinary function of a vec3 node. */
  map: (p: N) => N;
  /** Colour of a hit. Default: studio lighting of a plain material. */
  shade?: (h: { p: N; n: N; v: N; trap: N; ao: N; shadow: N; steps: N; t: N }) => N;
  steps?: number;
  /** Step safety factor below 1 for functions that are not true distances. */
  relax?: number;
  /** Hit tolerance as a fraction of the distance. */
  eps?: number;
  shadows?: boolean;
  aoScale?: number;
}
export class RaySolid {
  readonly mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicNodeMaterial>;
  /** Number of marching steps, changeable at run time. */
  readonly steps: N;
  readonly half: N;
  constructor(readonly o: SolidOptions) {
    this.steps = uniform(o.steps ?? 96, 'int'); this.half = uniform(new THREE.Vector3(...o.size).multiplyScalar(0.5));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }), map = Fn(([p]: N[]) => vec2(o.map(p))), eps = o.eps ?? 0.0011;
    const march = Fn(() => {
      const { ro, rd, near, far } = localRay(this.half), t = near.add(0.0005).toVar(), hit = float(-1).toVar(), trap = float(0).toVar(), used = float(0).toVar();
      Loop({ start: int(0), end: this.steps, type: 'int', condition: '<' }, () => {
        const d = map(ro.add(rd.mul(t))).toVar();
        If(abs(d.x).lessThan(t.mul(eps).add(0.00012)), () => { hit.assign(t); trap.assign(d.y); Break(); });
        t.addAssign(d.x.mul(o.relax ?? 1)); used.addAssign(1);
        If(t.greaterThan(far), () => { Break(); });
      });
      return vec4(hit, trap, used, 0);
    });
    const r = march().toVar(), ray = localRay(this.half), p = ray.ro.add(ray.rd.mul(r.x)).toVar();
    m.depthNode = localDepth(p);
    m.colorNode = Fn(() => {
      Discard(r.x.lessThan(0));
      const e = r.x.mul(0.0009).add(0.0002).toVar(), k = vec2(1, -1), n = normalize(k.xyy.mul(map(p.add(k.xyy.mul(e))).x).add(k.yyx.mul(map(p.add(k.yyx.mul(e))).x)).add(k.yxy.mul(map(p.add(k.yxy.mul(e))).x)).add(k.xxx.mul(map(p.add(k.xxx.mul(e))).x))).toVar();
      const s = o.aoScale ?? 0.05, ao = float(0).toVar(), w = float(1).toVar();
      for (let i = 1; i <= 4; i++) { const h = s * i; ao.addAssign(float(h).sub(map(p.add(n.mul(h))).x).mul(w)); w.mulAssign(0.62); }
      const occ = float(1).sub(ao.mul(0.55 / s)).clamp(0.05, 1).toVar(), sh = float(1).toVar();
      if (o.shadows !== false) { const l = normalize(vec3(0.55, 0.8, 0.45)), q = e.mul(6).toVar(); Loop(18, () => { const d = map(p.add(n.mul(e.mul(3))).add(l.mul(q))).x; sh.assign(min(sh, d.mul(9).div(q))); q.addAssign(d.clamp(0.004, 0.12)); If(sh.lessThan(0.02), () => { Break(); }); }); }
      const h = { p, n, v: ray.rd.negate(), trap: r.y, ao: occ, shadow: smoothstep(0, 1, sh), steps: r.z, t: r.x };
      return (o.shade ?? ((x) => studio(x.n, x.v, vec3(0.6), { ao: x.ao, shadow: x.shadow })))(h);
    })();
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(...o.size), m); this.mesh.name = 'ray-solid'; this.mesh.castShadow = false;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

export interface VolumeOptions {
  size: [number, number, number];
  /** Emission (rgb, per metre) and absorption (a, per metre) at a local point. */
  density: (p: N, rd: N) => N;
  steps?: number;
  /** Multiplies emission. */
  bright?: number;
}
/** Glowing or absorbing volume. Solid things in front of the box hide it; things inside are tinted by it. */
export class RayVolume {
  readonly mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicNodeMaterial>;
  readonly steps: N; readonly bright = uniform(1);
  private outer: THREE.MeshBasicNodeMaterial; private inner: THREE.MeshBasicNodeMaterial; private inv = new THREE.Matrix4(); private q = new THREE.Vector3();
  constructor(readonly o: VolumeOptions) {
    this.steps = uniform(o.steps ?? 48, 'int'); this.bright.value = o.bright ?? 1; const half = vec3(o.size[0] / 2, o.size[1] / 2, o.size[2] / 2);
    const make = (inside: boolean) => {
      const m = new THREE.MeshBasicNodeMaterial({ side: inside ? THREE.BackSide : THREE.FrontSide, transparent: true, depthWrite: false, depthTest: !inside, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
      m.premultipliedAlpha = true;
      m.outputNode = Fn(() => {
        const { ro, rd, near, far } = localRay(half), n = float(this.steps), h = far.sub(near).max(0).div(n).toVar(), t = near.add(h.mul(interleavedGradientNoise(screenCoordinate))).toVar(), col = vec3(0).toVar(), tr = float(1).toVar();
        Loop({ start: int(0), end: this.steps, type: 'int', condition: '<' }, () => { const d = o.density(ro.add(rd.mul(t)), rd).toVar(), a = exp(d.w.mul(h).negate()).toVar(); col.addAssign(d.rgb.mul(h).mul(tr)); tr.mulAssign(a); t.addAssign(h); If(tr.lessThan(0.01), () => { Break(); }); });
        return vec4(col.mul(this.bright).mul(GLOW), float(1).sub(tr));
      })();
      return m;
    };
    this.outer = make(false); this.inner = make(true);
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(...o.size), this.outer); this.mesh.renderOrder = 6; this.mesh.name = 'ray-volume';
    this.mesh.onBeforeRender = (_r, _s, cam) => { void cam; };
  }
  /** Call every frame with the camera so the volume also works from the inside. */
  track(camera: THREE.Camera): void { this.q.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inv.copy(this.mesh.matrixWorld).invert()); const [w, h, d] = this.o.size, e = 0.08; const inside = Math.abs(this.q.x) < w / 2 + e && Math.abs(this.q.y) < h / 2 + e && Math.abs(this.q.z) < d / 2 + e; const m = inside ? this.inner : this.outer; if (this.mesh.material !== m) this.mesh.material = m; }
  dispose(): void { this.mesh.geometry.dispose(); this.outer.dispose(); this.inner.dispose(); }
}
void length;
