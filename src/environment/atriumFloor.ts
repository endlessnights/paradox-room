/**
 * The atrium floor: polished black marble with a hyperbolic {7,3} mosaic
 * inlaid in brass under the suspended sculpture. The mosaic is evaluated per
 * pixel by folding the Poincare disk into one Schwarz triangle, so the lines stay
 * sharp at any distance. A blurred planar reflection sits on top.
 */
import * as THREE from 'three/webgpu';
import { TSL, type N } from '../rendering/tsl';
import type { MaterialLibrary } from '../materials/library';
import { UNREFLECTED } from '../rendering/detail';
import { PLAN } from './plan';
import { bound, inZones } from '../rendering/fastpath';
import { settings } from '../settings/settings';

const { Fn, vec2, vec3, vec4, float, uniform, positionWorld, texture, mix, smoothstep, length, dot, abs, Loop, If, color, reflector, normalView, positionViewDirection, fwidth, atan, fract, screenUV, int, min, max, select, sin, cos, time } = TSL;

export class AtriumFloor {
  readonly mesh: THREE.Mesh;
  readonly reflectStrength = uniform(1);
  private mirror: N = null;
  /** Told about every camera that looks at the room from below the floor. */
  onCamera: (mirrored: THREE.Camera, of: THREE.Camera) => void = () => {};
  /** Things that are left out of the reflection. */
  skip: () => Iterable<THREE.Object3D> = () => [];

  constructor(lib: MaterialLibrary) {
    const w = 2 * PLAN.innerX, d = 2 * PLAN.halfZ, cz = 0;
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardNodeMaterial();
    const P = 7, Q = 3;
    // circle orthogonal to the unit circle that mirrors the third side of the (2,3,7) triangle
    const cq = Math.cos(Math.PI / Q), sp = Math.sin(Math.PI / P), c0 = cq / Math.sqrt(cq * cq - sp * sp), r0 = sp / Math.sqrt(cq * cq - sp * sp);
    const R = 5.6;

    const mosaic = Fn(([p0]: N[]) => {
      const z = p0.div(R).toVar(), scale = float(1).toVar(), flips = float(0).toVar(), gen = float(0).toVar();
      const seg = (2 * Math.PI) / P;
      Loop(14, () => {
        const a = atan(z.y, z.x).toVar(), r = length(z);
        const k = TSL.floor(a.div(seg).add(0.5));
        a.subAssign(k.mul(seg));
        flips.addAssign(select(a.lessThan(0), float(1), float(0)));
        a.assign(abs(a));
        z.assign(vec2(cos(a), sin(a)).mul(r));
        const dz = z.sub(vec2(c0, 0)).toVar(), d2 = dot(dz, dz);
        If(d2.lessThan(r0 * r0), () => {
          const s = float(r0 * r0).div(d2);
          z.assign(dz.mul(s).add(vec2(c0, 0)));
          scale.mulAssign(s); flips.addAssign(1); gen.addAssign(1);
        }).Else(() => { TSL.Break(); });
      });
      const edge = abs(length(z.sub(vec2(c0, 0))).sub(r0)).div(scale).mul(R);
      const spoke = abs(z.y).div(scale).mul(R);
      return vec4(edge, spoke, fract(flips.mul(0.5)).mul(2), gen);
    });

    const p = positionWorld.xz.sub(vec2(0, PLAN.domeZ)).toVar();
    const rad = length(p).toVar();
    const t = mosaic(p).toVar();
    const px = fwidth(rad).mul(0.75).add(0.0004);
    const line = (dist: N, half: number): N => smoothstep(px, px.negate(), dist.sub(half));
    const inside = smoothstep(px, px.negate(), rad.sub(R * 0.985));
    const conf = rad.div(R).pow(2).oneMinus().max(0.02); // lines get thinner towards the rim
    const inlay = max(line(t.x, conf.mul(0.016) as any), line(t.y, conf.mul(0.004) as any)).mul(inside).toVar();
    // concentric brass rings, degree ticks and eight compass rays outside the disk
    const ang = atan(p.y, p.x);
    const ringAt = (r: number, w: number) => line(abs(rad.sub(r)), w);
    const tick = (n: number, r1: number, r2: number, w: number) => line(abs(fract(ang.div(Math.PI * 2).mul(n).add(0.5)).sub(0.5)).mul((Math.PI * 2) / n).mul(rad), w).mul(smoothstep(0, 0.002, rad.sub(r1))).mul(smoothstep(0, 0.002, float(r2).sub(rad)));
    const outer = max(max(ringAt(R, 0.035), ringAt(6.35, 0.012)), max(ringAt(6.5, 0.012), max(tick(360, 5.7, 5.85, 0.0035), max(tick(72, 5.7, 6.0, 0.006), tick(8, 6.5, 30, 0.012)))));
    const brass = max(inlay, outer).clamp(0, 1).toVar();

    const uvw = positionWorld.xz.mul(1 / 1.8);
    const ma = texture(lib.tex.marble.a, uvw), mb = texture(lib.tex.marble.a, uvw.yx.mul(0.61).add(0.31));
    const vein = ma.x.mul(ma.x), cloud = ma.y.mul(ma.y);
    const dark = mix(mix(color(0x0a0b0e), color(0x17191f), cloud), color(0x8a6c3c), vein.mul(0.75));
    const light = mix(mix(color(0x4c4943), color(0x6d675c), mb.y.mul(mb.y)), color(0x2a2a2c), mb.x.mul(mb.x));
    const green = mix(color(0x0d211b), color(0x1c4236), cloud).add(vein.mul(0.1));
    const inField = mix(dark, mix(light, green, smoothstep(0.5, 1.5, t.w.mod(2))), t.z.mul(0.85).add(0.0).clamp(0, 1));
    // square slabs outside the disk
    const sl = fract(positionWorld.xz.div(2).add(0.5)).sub(0.5).abs();
    const joint = smoothstep(0.4985, 0.4965, max(sl.x, sl.y));
    const chk = fract(TSL.floor(positionWorld.x.div(2).add(0.5)).add(TSL.floor(positionWorld.z.div(2).add(0.5))).mul(0.5)).mul(2);
    const slabs = mix(dark, light.mul(0.75), chk.mul(0.62)).mul(joint.mul(0.6).add(0.4));
    const stone = mix(slabs, inField, inside).mul(0.95);
    const metalTex = texture(lib.tex.metal.a, positionWorld.xz.mul(2.8));
    m.colorNode = mix(stone, color(0xd9a84e).mul(metalTex.r.mul(metalTex.r)), brass);
    m.metalnessNode = brass;
    const rough = mix(ma.a.mul(0.9).add(cloud.mul(0.05)).add(joint.oneMinus().mul(0.3)), metalTex.a.sub(0.5).mul(0.4).add(0.26), brass).toVar();
    m.roughnessNode = rough;

    const scale = settings.profile.reflections;
    if (scale > 0) {
      const mir = (this.mirror = reflector({ resolutionScale: scale, generateMipmaps: true, bounces: false, samples: settings.profile.msaa }));
      const base = (mir as any).reflector, cam = base.getVirtualCamera.bind(base); base.getVirtualCamera = (c: THREE.Camera) => { const v = cam(c); v.layers.mask = c.layers.mask & ~(1 << UNREFLECTED); this.onCamera(v, c); return v; };
      const draw = base.updateBefore.bind(base); base.updateBefore = (f: any) => { const off: THREE.Object3D[] = []; for (const o of this.skip()) if (o.visible) { o.visible = false; off.push(o); } try { return draw(f); } finally { for (const o of off) o.visible = true; } };
      mir.target.rotateX(-Math.PI / 2);
      mir.target.position.set(0, 0.001, cz);
      const fres = float(1).sub(dot(normalView, positionViewDirection).max(0)).pow(5);
      const F = mix(float(0.045), float(0.72), brass).add(fres.mul(0.75)).clamp(0, 1);
      const blur = rough.mul(9).clamp(0, 5);
      const img = (TSL.textureBicubicLevel ?? ((n: N, l: N) => n.level(l)))(mir, blur);
      m.emissiveNode = img.rgb.mul(mix(vec3(1), vec3(0.95, 0.72, 0.4), brass)).mul(F).mul(this.reflectStrength);
      // The mirror already contains the room, so the probe reflection is switched off here.
      (m.userData as any).noRoomEnv = true;
    }
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.position.set(0, 0, cz);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'atrium-floor'; bound(this.mesh, new THREE.Sphere(new THREE.Vector3(0, 0, cz), Math.hypot(w, d) / 2)); inZones(this.mesh, ['atrium', 'cosmos']);
    if (this.mirror) this.mesh.add(this.mirror.target), (this.mirror.target.position.z = 0);
  }
}
